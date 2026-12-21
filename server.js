'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

/* Загружаем .env, если файл существует */
try {
  if (typeof process.loadEnvFile === 'function' && fs.existsSync(path.join(__dirname, '.env'))) {
    process.loadEnvFile(path.join(__dirname, '.env'));
  }
} catch {}

const db = require('./db');

const PORT = Number(process.env.PORT) || 3050;
const SESSION_COOKIE = 'oborot_session';
const STATIC_FILES = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/styles.css', 'styles.css'],
  ['/app.js', 'app.js']
]);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const out = {};
  raw.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  });
  return out;
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function sessionCookieHeader(token, maxAgeSec) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}`;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 5 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, db: db.getMode() });
    }

    const cookies = parseCookies(req);
    const token = cookies[SESSION_COOKIE] || '';

    /* ── Авторизация и регистрация ── */
    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const user = await db.getUserBySession(token);
      return sendJson(res, 200, { user });
    }

    if (pathname === '/api/auth/register' && req.method === 'POST') {
      const body = await readBody(req);
      const user = await db.registerUser(body);
      const newToken = await db.createSession(user.id);
      return sendJson(res, 201, { user }, { 'Set-Cookie': sessionCookieHeader(newToken, 30 * 24 * 3600) });
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readBody(req);
      const user = await db.authenticateUser(body);
      if (!user) return sendJson(res, 401, { error: 'Неверный логин или пароль' });
      const newToken = await db.createSession(user.id);
      return sendJson(res, 200, { user }, { 'Set-Cookie': sessionCookieHeader(newToken, 30 * 24 * 3600) });
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      await db.deleteSession(token);
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookieHeader('', 0) });
    }

    /* ── Защищённые данные пользователя ── */
    if (pathname.startsWith('/api/')) {
      const user = await db.getUserBySession(token);
      if (!user) return sendJson(res, 401, { error: 'Требуется авторизация' });

      if (pathname === '/api/state') {
        if (req.method === 'GET') {
          return sendJson(res, 200, { state: await db.getState(user.id) });
        }
        if (req.method === 'PUT' || req.method === 'POST') {
          const body = await readBody(req);
          await db.saveState(user.id, body);
          return sendJson(res, 200, { ok: true });
        }
      }

      if (pathname === '/api/transactions') {
        if (req.method === 'GET') {
          return sendJson(res, 200, { transactions: await db.listTransactions(user.id) });
        }
        if (req.method === 'POST') {
          const body = await readBody(req);
          const created = await db.createTransaction(user.id, body);
          return sendJson(res, 201, { transaction: created });
        }
      }

      if (pathname.startsWith('/api/transactions/')) {
        const id = decodeURIComponent(pathname.slice('/api/transactions/'.length));
        if (!id) return sendJson(res, 400, { error: 'Missing id' });
        if (req.method === 'PUT' || req.method === 'PATCH') {
          const body = await readBody(req);
          const updated = await db.updateTransaction(user.id, id, body);
          return updated ? sendJson(res, 200, { transaction: updated }) : sendJson(res, 404, { error: 'Not found' });
        }
        if (req.method === 'DELETE') {
          const ok = await db.deleteTransaction(user.id, id);
          return ok ? sendJson(res, 200, { ok: true }) : sendJson(res, 404, { error: 'Not found' });
        }
      }

      if (pathname === '/api/settings' && req.method === 'PATCH') {
        const body = await readBody(req);
        if (typeof body.budget === 'number' && body.budget > 0) await db.setSetting(user.id, 'budget', body.budget);
        if (typeof body.sound === 'boolean') await db.setSetting(user.id, 'sound', body.sound);
        if (typeof body.sort === 'string') await db.setSetting(user.id, 'sort', body.sort);
        if (typeof body.welcomeSeen === 'boolean') await db.setSetting(user.id, 'welcomeSeen', body.welcomeSeen);
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 404, { error: 'API route not found' });
    }

    const fileName = STATIC_FILES.get(pathname);
    if (!fileName) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    const filePath = path.join(__dirname, fileName);
    const data = await fs.promises.readFile(filePath);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fileName)] || 'application/octet-stream' });
    res.end(data);
  } catch (err) {
    const status = err.status || (err.message === 'Invalid JSON' || err.message.startsWith('Invalid') || err.message.includes('должен') || err.message.includes('может') || err.message.includes('required') ? 400 : 500);
    if (pathname.startsWith('/api/')) return sendJson(res, status, { error: err.message });
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
});

db.initDb()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`Оборот backend (${db.getMode()}) запущен: http://localhost:${PORT}`);
      console.log(`База данных: ${db.getLocation()}`);
    });
  })
  .catch(err => {
    console.error('Ошибка инициализации БД:', err);
    process.exit(1);
  });
