const fs = require('fs');
const http = require('http');
const path = require('path');
const { corsHeaders, requestText } = require('./lib/gas-proxy');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 5174);

loadEnv(path.join(ROOT, '.env.local'));

const GAS_URL = process.env.GAS_URL || process.env.VITE_GAS_URL;

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname === '/api/gas') {
      await proxyGas(req, res, url);
      return;
    }

    serveStatic(url.pathname, res);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: err.message }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Plan Promote dev server: http://127.0.0.1:${PORT}/index.html`);
  console.log(GAS_URL ? 'GAS proxy: enabled' : 'GAS proxy: missing VITE_GAS_URL in frontend/.env.local');
});

function serveStatic(requestPath, res) {
  const cleanPath = decodeURIComponent(requestPath === '/' ? '/index.html' : requestPath);
  const filePath = path.normalize(path.join(PUBLIC_DIR, cleanPath));

  if (!isPathInside(filePath, PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const finalPath = fs.existsSync(filePath) && fs.statSync(filePath).isFile()
    ? filePath
    : path.join(PUBLIC_DIR, 'index.html');

  res.writeHead(200, { 'Content-Type': contentType(finalPath) });
  fs.createReadStream(finalPath).pipe(res);
}

function isPathInside(filePath, parentDir) {
  const relative = path.relative(parentDir, filePath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

async function proxyGas(req, res, sourceUrl) {
  if (!GAS_URL) {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Missing VITE_GAS_URL in frontend/.env.local' }));
    return;
  }

  if (req.method !== 'GET' && req.method !== 'POST' && req.method !== 'OPTIONS') {
    res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
    return;
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders());
    res.end();
    return;
  }

  const target = new URL(GAS_URL);
  if (req.method === 'GET') {
    sourceUrl.searchParams.forEach((value, key) => target.searchParams.set(key, value));
  }

  const body = req.method === 'POST' ? await readBody(req) : '';
  const upstream = await requestText(target, req.method, body);

  res.writeHead(upstream.statusCode || 200, {
    ...corsHeaders(),
    'Content-Type': upstream.contentType || 'application/json; charset=utf-8',
  });
  res.end(upstream.text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function loadEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  fs.readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .forEach(line => {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)\s*$/);
      if (!match) return;
      const [, key, rawValue] = match;
      if (process.env[key] !== undefined) return;
      process.env[key] = rawValue.replace(/^['"]|['"]$/g, '');
    });
}

function contentType(filePath) {
  const ext = path.extname(filePath);
  return {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
  }[ext] || 'application/octet-stream';
}
