const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const tickets = require('./tickets');

const host = '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const adminPort = Number(process.env.ADMIN_PORT || 3001);
const adminPassword = process.env.GRONNBANK_ADMIN_PASSWORD;
const useSecureCookie = process.env.COOKIE_SECURE === '1';
const sessionSeconds = 2 * 60 * 60;
const priorities = ['Lav', 'Normal', 'Høy'];
const activeStatuses = ['Åpen', 'Pågår', 'Løst'];
const assetTypes = {
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  webp: 'image/webp',
  woff2: 'font/woff2',
};

const sessions = new Map();

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function requestError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw requestError(415, 'Forespørselen må bruke JSON.');
  }

  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes <= 24 * 1024) chunks.push(chunk);
  }
  if (bytes > 24 * 1024) throw requestError(413, 'Forespørselen er for stor.');

  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw requestError(400, 'JSON-innholdet er ugyldig.');
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw requestError(400, 'JSON-innholdet må være et objekt.');
  }
  return data;
}

function cookieName(role) {
  return role === 'admin' ? 'gronnbank_admin' : 'gronnbank_client';
}

function sessionId(req, role) {
  const cookie = (req.headers.cookie || '').split(';').map((part) => part.trim());
  const prefix = cookieName(role) + '=';
  return cookie.find((part) => part.startsWith(prefix))?.slice(prefix.length);
}

function sessionCookie(role, id, maxAge) {
  const secure = useSecureCookie ? '; Secure' : '';
  return `${cookieName(role)}=${id}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

setInterval(() => {
  for (const [id, session] of sessions) {
    if (session.expiresAt <= Date.now()) sessions.delete(id);
  }
}, 15 * 60 * 1000).unref();

function readText(value, label, maxLength, required = true) {
  if (typeof value !== 'string') {
    throw requestError(400, `${label} må være tekst.`);
  }
  const result = value.trim();
  if ((required && !result) || result.length > maxLength) {
    const message = required && !result ? `Fyll inn ${label.toLowerCase()}.`
      : `${label} kan ha maks ${maxLength} tegn.`;
    throw requestError(400, message);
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

async function handleRequest(req, res, role) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'");

  const { pathname } = new URL(req.url, 'http://localhost');
  const method = req.method;

  if (method === 'GET' && pathname === '/healthz') {
    try {
      await tickets.pool.query('SELECT 1');
    } catch {
      return sendJson(res, 503, { status: 'unavailable' });
    }
    return sendJson(res, 200, { status: 'ok' });
  }
  if (role === 'admin' && method === 'GET' && (pathname === '/' || pathname === '/admin/')) {
    res.writeHead(302, { Location: '/admin' });
    return res.end();
  }
  const asset = pathname.match(/^\/assets\/([\w-]+\.(js|css|webp|woff2))$/);
  const page = role === 'admin' ? '/admin' : '/';
  if (method === 'GET' && (pathname === page || asset)) {
    const file = asset ? path.join('assets', asset[1]) : 'index.html';
    let content;
    try {
      content = fs.readFileSync(path.join(__dirname, 'public', file));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const message = asset ? 'Filen finnes ikke.' : 'Bygg React-appen med npm run build først.';
      return sendJson(res, asset ? 404 : 503, { error: message });
    }
    const type = asset ? assetTypes[asset[2]] : 'text/html; charset=utf-8';
    res.writeHead(200, { 'Content-Type': type });
    return res.end(content);
  }
  if (!pathname.startsWith('/api/')) {
    return sendJson(res, 404, { error: 'Siden finnes ikke.' });
  }

  const fetchSite = req.headers['sec-fetch-site'];
  if (method !== 'GET' && fetchSite && !['same-origin', 'none'].includes(fetchSite)) {
    throw requestError(403, 'Forespørselen kommer fra et annet nettsted.');
  }

  if (method === 'POST' && pathname === '/api/login') {
    const body = await readJson(req);
    const correctAdminPassword = adminPassword && body.password === adminPassword;
    if (body.username !== role || (role === 'admin' && !correctAdminPassword)) {
      throw requestError(401, 'Feil brukernavn eller passord.');
    }

    const user = { username: role, role };
    sessions.delete(sessionId(req, role));
    const id = randomBytes(32).toString('hex');
    sessions.set(id, { user, expiresAt: Date.now() + sessionSeconds * 1000 });
    res.setHeader('Set-Cookie', sessionCookie(role, id, sessionSeconds));
    return sendJson(res, 200, user);
  }

  const id = sessionId(req, role);
  const session = sessions.get(id);
  if (!session || session.expiresAt <= Date.now()) {
    sessions.delete(id);
    throw requestError(401, 'Logg inn for å fortsette.');
  }
  const user = session.user;
  if (user.role !== role) throw requestError(403, 'Denne økten tilhører en annen rolle.');

  if (method === 'GET' && pathname === '/api/session') {
    return sendJson(res, 200, user);
  }
  if (method === 'POST' && pathname === '/api/logout') {
    sessions.delete(id);
    res.setHeader('Set-Cookie', sessionCookie(role, '', 0));
    res.writeHead(204);
    return res.end();
  }
  if (method === 'GET' && pathname === '/api/tickets') {
    const records = await tickets.list(role === 'normal' ? user.username : null);
    return sendJson(res, 200, records);
  }
  if (method === 'POST' && pathname === '/api/tickets') {
    const body = await readJson(req);
    const now = new Date().toISOString();
    const ticket = await tickets.create({
      ...ticketFields(body),
      owner: user.username,
      status: 'Åpen',
      resolution: '',
      createdAt: now,
      updatedAt: now,
      closedAt: null,
    });
    return sendJson(res, 201, ticket);
  }

  const ticketPath = pathname.match(/^\/api\/tickets\/(\d+)(\/close)?$/);
  if (ticketPath && ((method === 'PATCH' && !ticketPath[2]) || (method === 'POST' && ticketPath[2]))) {
    if (user.role !== 'admin') {
      throw requestError(403, 'Bare admin kan endre eller avslutte saker.');
    }
    const body = await readJson(req);
    const ticketId = Number(ticketPath[1]);
    if (!Number.isSafeInteger(ticketId)) throw requestError(404, 'Saken finnes ikke.');
    const ticket = await tickets.get(ticketId);
    if (!ticket) throw requestError(404, 'Saken finnes ikke.');
    if (ticket.status === 'Avsluttet') throw requestError(409, 'Saken er allerede avsluttet.');

    const now = new Date().toISOString();
    if (ticketPath[2]) {
      const resolution = readText(body.resolution, 'Løsningsnotat', 2000);
      const updatedTicket = await tickets.closeTicket(ticketId, resolution, now);
      if (!updatedTicket) throw requestError(409, 'Saken er allerede avsluttet.');
      return sendJson(res, 200, updatedTicket);
    }

    if (!activeStatuses.includes(body.status)) {
      throw requestError(400, 'Velg en gyldig status. Bruk Avslutt sak for å avslutte.');
    }
    const resolution = readText(body.resolution ?? '', 'Løsningsnotat', 2000, body.status === 'Løst');
    const updatedTicket = await tickets.update({
      ...ticket, ...ticketFields(body), status: body.status, resolution, updatedAt: now,
    });
    if (!updatedTicket) throw requestError(409, 'Saken er allerede avsluttet.');
    return sendJson(res, 200, updatedTicket);
  }

  return sendJson(res, 404, { error: 'API-adressen finnes ikke.' });
}

function createSiteServer(role) {
  // Porten som mottar forespørselen bestemmer rollen. Nettleseren kan ikke velge rolle selv.
  return http.createServer(async (req, res) => {
    try {
      await handleRequest(req, res, role);
    } catch (error) {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (error.status) {
        sendJson(res, error.status, { error: error.message });
        return;
      }
      console.error(error);
      sendJson(res, 500, { error: 'Serveren kunne ikke fullføre forespørselen.' });
    }
  });
}

const clientServer = createSiteServer('normal');
const adminServer = createSiteServer('admin');

async function startServer() {
  await tickets.initialize();
  clientServer.listen(port, host, () => console.log(`GrønnBank klient lytter på ${host}:${port}`));
  adminServer.listen(adminPort, host, () => console.log(`GrønnBank admin lytter på ${host}:${adminPort}`));
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error('Kunne ikke starte GrønnBank med PostgreSQL:', error.message);
    process.exitCode = 1;
  });
}

module.exports = { clientServer, adminServer, initializeDatabase: tickets.initialize };
