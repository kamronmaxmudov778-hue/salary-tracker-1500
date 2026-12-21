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
const handleApi = require('./api/index');

const PORT = Number(process.env.PORT) || 3050;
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

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (pathname.startsWith('/api/')) {
    return handleApi(req, res);
  }

  try {
    const fileName = STATIC_FILES.get(pathname);
    if (!fileName) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    const filePath = path.join(__dirname, fileName);
    const data = await fs.promises.readFile(filePath);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fileName)] || 'application/octet-stream' });
    res.end(data);
  } catch {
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
