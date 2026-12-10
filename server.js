const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
// GitHub's web upload may put the public files in the repository root.
const PUBLIC = fs.existsSync(path.join(PUBLIC_DIR, 'index.html')) ? PUBLIC_DIR : ROOT;
const DATA_FILE = path.join(ROOT, 'ideas.json');
const PORT = Number(process.env.PORT || 3000);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'maloy2026';
const sessions = new Map();
const submissions = new Map();

try {
  const saved = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  for (const idea of saved) submissions.set(idea.id, idea);
} catch (error) {
  if (error.code !== 'ENOENT') console.error('Не удалось прочитать ideas.json:', error.message);
}

function saveIdeas() {
  const tempFile = DATA_FILE + '.tmp';
  fs.writeFileSync(tempFile, JSON.stringify([...submissions.values()], null, 2), 'utf8');
  fs.renameSync(tempFile, DATA_FILE);
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 16_000) {
        reject(Object.assign(new Error('Слишком большой запрос'), { status: 413 }));
        req.destroy();
      }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}')); }
      catch { reject(Object.assign(new Error('Некорректный JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function clean(value, maxLength) {
  return String(value || '').replace(/[<>]/g, '').trim().slice(0, maxLength);
}

function authenticated(req) {
  const cookie = req.headers.cookie || '';
  const token = cookie.match(/(?:^|;\s*)maloy_session=([a-f0-9]+)/)?.[1];
  const expires = token && sessions.get(token);
  if (!expires) return false;
  if (expires < Date.now()) { sessions.delete(token); return false; }
  sessions.set(token, Date.now() + 8 * 60 * 60 * 1000);
  return true;
}

const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (req.method === 'POST' && url.pathname === '/api/ideas') {
      const body = await readBody(req);
      const name = clean(body.name, 50);
      const idea = clean(body.idea, 1200);
      if (name.length < 2 || idea.length < 12) return send(res, 400, { error: 'Укажи имя (от 2 символов) и идею (от 12 символов).' });
      const entry = { id: crypto.randomUUID(), name, idea, createdAt: new Date().toISOString() };
      submissions.set(entry.id, entry);
      saveIdeas();
      return send(res, 201, { ok: true });
    }

    if (req.method === 'POST' && url.pathname === '/api/login') {
      const body = await readBody(req);
      const supplied = Buffer.from(String(body.password || ''));
      const expected = Buffer.from(ADMIN_PASSWORD);
      const valid = supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
      if (!valid) return send(res, 401, { error: 'Пароль не подошёл.' });
      const token = crypto.randomBytes(32).toString('hex');
      sessions.set(token, Date.now() + 8 * 60 * 60 * 1000);
      return send(res, 200, { ok: true }, { 'Set-Cookie': `maloy_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800` });
    }

    if (req.method === 'POST' && url.pathname === '/api/logout') {
      const token = (req.headers.cookie || '').match(/(?:^|;\s*)maloy_session=([a-f0-9]+)/)?.[1];
      if (token) sessions.delete(token);
      return send(res, 200, { ok: true }, { 'Set-Cookie': 'maloy_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
    }

    if (url.pathname === '/api/ideas' && req.method === 'GET') {
      if (!authenticated(req)) return send(res, 401, { error: 'Нужен вход.' });
      const ideas = [...submissions.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return send(res, 200, { ideas });
    }

    if (url.pathname.startsWith('/api/ideas/') && req.method === 'DELETE') {
      if (!authenticated(req)) return send(res, 401, { error: 'Нужен вход.' });
      submissions.delete(decodeURIComponent(url.pathname.slice('/api/ideas/'.length)));
      saveIdeas();
      return send(res, 200, { ok: true });
    }

    let requestPath = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    if (requestPath === '/admin') requestPath = '/admin.html';
    if (PUBLIC === ROOT && requestPath.startsWith('/assets/')) {
      requestPath = '/' + path.basename(requestPath);
    }
    const relativePath = requestPath.replace(/^\/+/, '');
    const allowedFiles = PUBLIC === ROOT
      ? new Set(['index.html', 'admin.html', 'app.js', 'admin.js', 'styles.css', 'background.jpg', 'duo.jpg', 'portrait.jpg'])
      : new Set(['index.html', 'admin.html', 'app.js', 'admin.js', 'styles.css', 'assets/background.jpg', 'assets/duo.jpg', 'assets/portrait.jpg']);
    if (!allowedFiles.has(relativePath)) return send(res, 404, { error: 'Страница не найдена.' });
    const file = path.resolve(PUBLIC, relativePath);
    if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: 'Запрещено.' });
    fs.readFile(file, (error, content) => {
      if (error) return send(res, 404, { error: 'Страница не найдена.' });
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
      res.end(content);
    });
  } catch (error) {
    if (!res.headersSent) send(res, error.status || 500, { error: error.status ? error.message : 'Внутренняя ошибка сервера.' });
  }
});

server.listen(PORT, () => {
  console.log(`Сайт запущен: http://localhost:${PORT}`);
  console.log(`Админка: http://localhost:${PORT}/admin`);
  console.log(`Пароль админки: ${ADMIN_PASSWORD}`);
  console.log('Перед публикацией в интернете задайте свой ADMIN_PASSWORD.');
});
