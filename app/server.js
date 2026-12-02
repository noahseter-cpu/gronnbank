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

function createSiteServer(role) {
  const app = express();
  app.locals.role = role;
  app.disable('x-powered-by');
  app.disable('etag');
  app.enable('case sensitive routing');
  app.enable('strict routing');

  app.use(setResponseHeaders);
  app.head(/^(?!\/api\/)/, pageNotFound);
  app.get('/healthz', checkHealth);

  if (role === 'admin') {
    app.get(['/', '/admin/'], redirectToAdmin);
    app.get('/admin', showAppPage);
  } else {
    app.get('/', showAppPage);
  }

  app.get(/^\/assets\/([\w-]+\.(js|css|webp|woff2))$/, showAsset);

  const apiPath = /^\/api\//;
  app.all(apiPath, checkOrigin);
  app.post('/api/login', readJson, logIn);

  app.all(apiPath, requireSession);
  app.head(apiPath, apiNotFound);
  app.get('/api/session', showSession);
  app.post('/api/logout', logOut);
  app.get('/api/tickets', listTickets);
  app.post('/api/tickets', readJson, createTicket);
  app.patch(/^\/api\/tickets\/(?<ticketId>\d+)$/, requireAdmin, readJson, loadOpenTicket, editTicket);
  app.post(/^\/api\/tickets\/(?<ticketId>\d+)\/close$/, requireAdmin, readJson, loadOpenTicket, closeTicket);

  app.all(apiPath, apiNotFound);
  app.use(pageNotFound);
  app.use(handleError);
  return http.createServer(app);
}

function setResponseHeaders(req, res, next) {
  res.set({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
  });
  next();
}

async function checkHealth(req, res) {
  try {
    await tickets.pool.query('SELECT 1');
  } catch {
    return res.status(503).json({ status: 'unavailable' });
  }
  res.json({ status: 'ok' });
}

function redirectToAdmin(req, res) {
  res.set('Location', '/admin');
  res.status(302).end();
}

function showAppPage(req, res) {
  return sendPublicFile(res, 'index.html', 'text/html; charset=utf-8', 503, 'Bygg React-appen med npm run build først.');
}

function showAsset(req, res) {
  const filename = req.params[0];
  const extension = req.params[1];
  return sendPublicFile(res, path.join('assets', filename), assetTypes[extension], 404, 'Filen finnes ikke.');
}

async function sendPublicFile(res, file, contentType, missingStatus, missingMessage) {
  let content;
  try {
    content = await readFile(path.join(publicFolder, file));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return res.status(missingStatus).json({ error: missingMessage });
  }
  res.set('Content-Type', contentType);
  res.end(content);
}

function requireJsonType(req, res, next) {
  const contentType = req.get('content-type') || '';
  const mediaType = contentType.split(';')[0].trim().toLowerCase();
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

function checkOrigin(req, res, next) {
  const fetchSite = req.get('sec-fetch-site');
  if (req.method !== 'GET' && fetchSite && !['same-origin', 'none'].includes(fetchSite)) {
    throw requestError(403, 'Forespørselen kommer fra et annet nettsted.');
  }
  next();
}

function cookieName(role) {
  if (role === 'admin') return 'gronnbank_admin';
  return 'gronnbank_client';
}

function sessionId(req, role) {
  const cookies = req.get('cookie') || '';
  const prefix = cookieName(role) + '=';
  for (const cookie of cookies.split(';')) {
    const value = cookie.trim();
    if (value.startsWith(prefix)) return value.slice(prefix.length);
  }
}

function sessionCookie(role, id, maxAge) {
  let cookie = cookieName(role) + '=' + id + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge;
  if (useSecureCookie) cookie += '; Secure';
  return cookie;
}

setInterval(() => {
  for (const [id, session] of sessions) {
    if (session.expiresAt <= Date.now()) sessions.delete(id);
  }
}, 15 * 60 * 1000).unref();

function logIn(req, res) {
  const role = req.app.locals.role;
  let canLogIn = req.body.username === role;
  if (role === 'admin' && (!adminPassword || req.body.password !== adminPassword)) {
    canLogIn = false;
  }
  if (!canLogIn) {
    throw requestError(401, 'Feil brukernavn eller passord.');
  }

  const user = { username: role, role };
  sessions.delete(sessionId(req, role));
  const id = randomBytes(32).toString('hex');
  sessions.set(id, { user, expiresAt: Date.now() + sessionSeconds * 1000 });
  res.set('Set-Cookie', sessionCookie(role, id, sessionSeconds));
  res.json(user);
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

function showSession(req, res) {
  res.json(res.locals.user);
}

function logOut(req, res) {
  sessions.delete(res.locals.sessionId);
  res.set('Set-Cookie', sessionCookie(req.app.locals.role, '', 0));
  res.status(204).end();
}

function requireAdmin(req, res, next) {
  if (res.locals.user.role !== 'admin') {
    throw requestError(403, 'Bare admin kan endre eller avslutte saker.');
  }
  next();
}

async function listTickets(req, res) {
  const user = res.locals.user;
  let owner = null;
  if (user.role === 'normal') owner = user.username;

  const records = await tickets.list(owner);
  res.json(records);
}

async function createTicket(req, res) {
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
}

async function loadOpenTicket(req, res, next) {
  const ticketId = Number(req.params.ticketId);
  if (!Number.isSafeInteger(ticketId)) throw requestError(404, 'Saken finnes ikke.');

  const ticket = await tickets.get(ticketId);
  if (!ticket) throw requestError(404, 'Saken finnes ikke.');
  if (ticket.status === 'Avsluttet') throw requestError(409, 'Saken er allerede avsluttet.');

  res.locals.ticket = ticket;
  next();
}

async function editTicket(req, res) {
  const status = req.body.status;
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
}

async function closeTicket(req, res) {
  const ticketId = res.locals.ticket.id;
  const resolution = readText(req.body.resolution, 'Løsningsnotat', 2000);
  const ticket = await tickets.closeTicket(ticketId, resolution, new Date().toISOString());
  if (!ticket) throw requestError(409, 'Saken er allerede avsluttet.');
  res.json(ticket);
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

function apiNotFound(req, res) {
  res.status(404).json({ error: 'API-adressen finnes ikke.' });
}

function pageNotFound(req, res) {
  res.status(404).json({ error: 'Siden finnes ikke.' });
}

function requestError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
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
createSiteServer setter opp rutene. Serveren som tar imot forespørselen bestemmer rollen.
readJson leser JSON og sjekker at innholdet er et objekt og under grensa på 24 KB.
logIn lager en økt. requireSession finner økten med informasjonskapselen.
listTickets henter egne saker for normal. Admin får hele oversikten.
loadOpenTicket sjekker om saken kan endres. PostgreSQL sjekker status igjen ved lagring.
handleError sender feilmeldinger tilbake til nettsiden som JSON.
*/
