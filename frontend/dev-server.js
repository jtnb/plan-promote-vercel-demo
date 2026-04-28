const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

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

  if (!filePath.startsWith(PUBLIC_DIR)) {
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

function requestText(url, method, body, redirects = 0) {
  return new Promise((resolve, reject) => {
    const options = { method, headers: {} };
    if (method === 'POST') {
      options.headers['Content-Type'] = 'text/plain;charset=utf-8';
      options.headers['Content-Length'] = Buffer.byteLength(body);
    }

    const request = https.request(url, options, response => {
      const location = response.headers.location;
      if (location && response.statusCode >= 300 && response.statusCode < 400) {
        response.resume();
        if (redirects >= 5) {
          reject(new Error('Apps Script redirect limit exceeded'));
          return;
        }
        const nextUrl = new URL(location, url);
        const nextMethod = response.statusCode === 307 || response.statusCode === 308 ? method : 'GET';
        resolve(requestText(nextUrl, nextMethod, nextMethod === 'POST' ? body : '', redirects + 1));
        return;
      }

      let text = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { text += chunk; });
      response.on('end', () => {
        resolve({
          statusCode: response.statusCode,
          contentType: response.headers['content-type'],
          text,
        });
      });
    });

    request.on('error', reject);
    request.setTimeout(25000, () => request.destroy(new Error('Apps Script request timed out')));
    if (method === 'POST') request.write(body);
    request.end();
  });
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

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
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
