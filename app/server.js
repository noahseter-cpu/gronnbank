const http = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const express = require('express');
const tickets = require('./tickets');

const host = '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const adminPort = Number(process.env.ADMIN_PORT || 3001);
const adminPassword = process.env.GRONNBANK_ADMIN_PASSWORD;
const useSecureCookie = process.env.COOKIE_SECURE === '1';
const sessionSeconds = 2 * 60 * 60;
const priorities = ['Lav', 'Normal', 'Høy'];
const activeStatuses = ['Åpen', 'Pågår', 'Løst'];
const publicFolder = path.join(__dirname, 'public');
const assetTypes = {
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  webp: 'image/webp',
  woff2: 'font/woff2',
};

const sessions = new Map();

function requestError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function requireJsonType(req, res, next) {
  const mediaType = req.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (mediaType !== 'application/json') {
    throw requestError(415, 'Forespørselen må bruke JSON.');
  }
  next();
}

const parseJson = express.json({
  limit: 24 * 1024,
  strict: false,
  inflate: false,
  type: () => true,
  verify(req, res, buffer) {
    req.hasJsonBody = buffer.length > 0;
  },
});

function requireJsonObject(req, res, next) {
  if (!req.hasJsonBody) throw requestError(400, 'JSON-innholdet er ugyldig.');
  if (req.body === null || typeof req.body !== 'object' || Array.isArray(req.body)) {
    throw requestError(400, 'JSON-innholdet må være et objekt.');
  }
  next();
}

const readJson = [requireJsonType, parseJson, requireJsonObject];

function cookieName(role) {
  return role === 'admin' ? 'gronnbank_admin' : 'gronnbank_client';
}

function sessionId(req, role) {
  const cookie = (req.get('cookie') || '').split(';').map((part) => part.trim());
  const prefix = cookieName(role) + '=';
  return cookie.find((part) => part.startsWith(prefix))?.slice(prefix.length);
}

function sessionCookie(role, id, maxAge) {
  const secure = useSecureCookie ? '; Secure' : '';
  return cookieName(role) + '=' + id + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + secure;
}

setInterval(() => {
  for (const [id, session] of sessions) {
    if (session.expiresAt <= Date.now()) sessions.delete(id);
  }
}, 15 * 60 * 1000).unref();

function checkOrigin(req, res, next) {
  const fetchSite = req.get('sec-fetch-site');
  if (req.method !== 'GET' && fetchSite && !['same-origin', 'none'].includes(fetchSite)) {
    throw requestError(403, 'Forespørselen kommer fra et annet nettsted.');
  }
  next();
}

function requireSession(req, res, next) {
  const role = req.app.locals.role;
  const id = sessionId(req, role);
  const session = sessions.get(id);
  if (!session || session.expiresAt <= Date.now()) {
    sessions.delete(id);
    throw requestError(401, 'Logg inn for å fortsette.');
  }
  if (session.user.role !== role) {
    throw requestError(403, 'Denne økten tilhører en annen rolle.');
  }

  res.locals.sessionId = id;
  res.locals.user = session.user;
  next();
}

function requireAdmin(req, res, next) {
  if (res.locals.user.role !== 'admin') {
    throw requestError(403, 'Bare admin kan endre eller avslutte saker.');
  }
  next();
}

function readText(value, label, maxLength, required = true) {
  if (typeof value !== 'string') {
    throw requestError(400, label + ' må være tekst.');
  }
  const result = value.trim();
  if (required && !result) {
    throw requestError(400, 'Fyll inn ' + label.toLowerCase() + '.');
  }
  if (result.length > maxLength) {
    throw requestError(400, label + ' kan ha maks ' + maxLength + ' tegn.');
  }
  return result;
}

function ticketFields(body) {
  if (!priorities.includes(body.priority)) {
    throw requestError(400, 'Velg en gyldig prioritet.');
  }
  return {
    title: readText(body.title, 'Tittel', 120),
    reporter: readText(body.reporter, 'Innmelder', 100),
    description: readText(body.description, 'Beskrivelse', 2000),
    priority: body.priority,
  };
}

async function loadOpenTicket(req, res, next) {
  const ticketId = Number(req.params[0]);
  if (!Number.isSafeInteger(ticketId)) throw requestError(404, 'Saken finnes ikke.');
  const ticket = await tickets.get(ticketId);
  if (!ticket) throw requestError(404, 'Saken finnes ikke.');
  if (ticket.status === 'Avsluttet') throw requestError(409, 'Saken er allerede avsluttet.');
  res.locals.ticket = ticket;
  next();
}

async function sendPage(res, file, contentType, missingStatus, missingMessage) {
  let content;
  try {
    content = await readFile(path.join(publicFolder, file));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return res.status(missingStatus).json({ error: missingMessage });
  }
  return res.set('Content-Type', contentType).end(content);
}

function apiNotFound(req, res) {
  res.status(404).json({ error: 'API-adressen finnes ikke.' });
}

function pageNotFound(req, res) {
  res.status(404).json({ error: 'Siden finnes ikke.' });
}

function handleError(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Forespørselen er for stor.' });
  }
  if (['entity.parse.failed', 'encoding.unsupported', 'charset.unsupported'].includes(error.type)) {
    return res.status(400).json({ error: 'JSON-innholdet er ugyldig.' });
  }
  if (error.status) {
    return res.status(error.status).json({ error: error.message });
  }
  console.error(error);
  return res.status(500).json({ error: 'Serveren kunne ikke fullføre forespørselen.' });
}

function createSiteServer(role) {
  const app = express();
  app.locals.role = role;
  app.disable('x-powered-by');
  app.disable('etag');
  app.enable('case sensitive routing');
  app.enable('strict routing');

  app.use((req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
    });
    next();
  });

  app.head(/^(?!\/api\/)/, pageNotFound);

  app.get('/healthz', async (req, res) => {
    try {
      await tickets.pool.query('SELECT 1');
    } catch {
      return res.status(503).json({ status: 'unavailable' });
    }
    return res.json({ status: 'ok' });
  });

  if (role === 'admin') {
    app.get(['/', '/admin/'], (req, res) => {
      res.status(302).set('Location', '/admin').end();
    });
  }

  const page = role === 'admin' ? '/admin' : '/';
  app.get(page, (req, res) => {
    return sendPage(res, 'index.html', 'text/html; charset=utf-8', 503, 'Bygg React-appen med npm run build først.');
  });

  app.get(/^\/assets\/([\w-]+\.(js|css|webp|woff2))$/, (req, res) => {
    const filename = req.params[0];
    const extension = req.params[1];
    return sendPage(res, path.join('assets', filename), assetTypes[extension], 404, 'Filen finnes ikke.');
  });

  app.all(/^\/api\//, checkOrigin);
  app.post('/api/login', readJson, (req, res) => {
    const correctAdminPassword = adminPassword && req.body.password === adminPassword;
    if (req.body.username !== role || (role === 'admin' && !correctAdminPassword)) {
      throw requestError(401, 'Feil brukernavn eller passord.');
    }

    const user = { username: role, role };
    sessions.delete(sessionId(req, role));
    const id = randomBytes(32).toString('hex');
    sessions.set(id, { user, expiresAt: Date.now() + sessionSeconds * 1000 });
    return res.set('Set-Cookie', sessionCookie(role, id, sessionSeconds)).json(user);
  });

  app.all(/^\/api\//, requireSession);
  app.head(/^\/api\//, apiNotFound);

  app.get('/api/session', (req, res) => {
    res.json(res.locals.user);
  });

  app.post('/api/logout', (req, res) => {
    sessions.delete(res.locals.sessionId);
    res.set('Set-Cookie', sessionCookie(role, '', 0)).status(204).end();
  });

  app.get('/api/tickets', async (req, res) => {
    const owner = role === 'normal' ? res.locals.user.username : null;
    const records = await tickets.list(owner);
    res.json(records);
  });

  app.post('/api/tickets', readJson, async (req, res) => {
    const now = new Date().toISOString();
    const ticket = await tickets.create({
      ...ticketFields(req.body),
      owner: res.locals.user.username,
      status: 'Åpen',
      resolution: '',
      createdAt: now,
      updatedAt: now,
      closedAt: null,
    });
    res.status(201).json(ticket);
  });

  app.patch(/^\/api\/tickets\/(\d+)$/, requireAdmin, readJson, loadOpenTicket, async (req, res) => {
    const { status } = req.body;
    if (!activeStatuses.includes(status)) {
      throw requestError(400, 'Velg en gyldig status. Bruk Avslutt sak for å avslutte.');
    }

    const resolution = readText(req.body.resolution ?? '', 'Løsningsnotat', 2000, status === 'Løst');
    const ticket = await tickets.update({
      ...res.locals.ticket,
      ...ticketFields(req.body),
      status,
      resolution,
      updatedAt: new Date().toISOString(),
    });
    if (!ticket) throw requestError(409, 'Saken er allerede avsluttet.');
    res.json(ticket);
  });

  app.post(/^\/api\/tickets\/(\d+)\/close$/, requireAdmin, readJson, loadOpenTicket, async (req, res) => {
    const resolution = readText(req.body.resolution, 'Løsningsnotat', 2000);
    const ticket = await tickets.closeTicket(res.locals.ticket.id, resolution, new Date().toISOString());
    if (!ticket) throw requestError(409, 'Saken er allerede avsluttet.');
    res.json(ticket);
  });

  app.all(/^\/api\//, apiNotFound);
  app.use(pageNotFound);
  app.use(handleError);
  return http.createServer(app);
}

const clientServer = createSiteServer('normal');
const adminServer = createSiteServer('admin');

async function startServer() {
  await tickets.initialize();
  clientServer.listen(port, host, () => console.log('GrønnBank klient lytter på ' + host + ':' + port));
  adminServer.listen(adminPort, host, () => console.log('GrønnBank admin lytter på ' + host + ':' + adminPort));
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error('Kunne ikke starte GrønnBank med PostgreSQL:', error.message);
    process.exitCode = 1;
  });
}

module.exports = { clientServer, adminServer, initializeDatabase: tickets.initialize };

/*
readJson sjekker innholdstypen, leser JSON med Express og krever et objekt under størrelsesgrensen.
requireSession finner økten fra informasjonskapselen og sjekker at økten hører til denne siden.
createSiteServer lager én Express-app for klienten og én for admin. Porten bestemmer hvilken rolle som kan logge inn.
app.get leser, app.post oppretter eller utfører en handling, og app.patch endrer en sak.
loadOpenTicket henter en sak før redigering. PostgreSQL sjekker status igjen når endringen lagres.
handleError gir React samme JSON-format når en rute eller Express melder om feil.
*/
