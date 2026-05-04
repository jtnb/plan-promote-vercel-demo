const { htmlToText, requestText } = require('../lib/gas-proxy');

const GAS_URL = process.env.GAS_URL;

module.exports = async function handler(req, res) {
  const corsOrigin = resolveCorsOrigin(req);
  if (corsOrigin) res.setHeader('Access-Control-Allow-Origin', corsOrigin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(corsOrigin ? 204 : 403).end();
    return;
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  try {
    if (!GAS_URL) {
      res.status(500).json({
        ok: false,
        error: 'Missing Vercel Environment Variable: GAS_URL',
      });
      return;
    }

    const target = new URL(GAS_URL);

    if (req.method === 'GET') {
      Object.entries(req.query || {}).forEach(([key, value]) => {
        if (Array.isArray(value)) {
          value.forEach(item => target.searchParams.append(key, item));
        } else if (value !== undefined) {
          target.searchParams.set(key, value);
        }
      });
    }

    const body = req.method === 'POST'
      ? (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}))
      : '';

    const upstream = await requestText(target, req.method, body);
    const contentType = upstream.contentType || '';
    if (!contentType.includes('application/json')) {
      res.status(200);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.send(JSON.stringify({
        ok: false,
        error: htmlToText(upstream.text) || `Apps Script returned HTTP ${upstream.statusCode || 500}`,
        upstreamStatus: upstream.statusCode || 500,
      }));
      return;
    }

    res.status(upstream.statusCode || 200);
    res.setHeader('Content-Type', contentType);
    res.send(upstream.text);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err.message || 'Apps Script proxy failed',
    });
  }
};

function resolveCorsOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return '';

  const requestOrigin = getRequestOrigin(req);
  const allowedOrigins = new Set([
    requestOrigin,
    ...splitOrigins(process.env.ALLOWED_ORIGINS),
    process.env.ALLOWED_ORIGIN,
    process.env.FRONTEND_URL,
    vercelOrigin(process.env.VERCEL_URL),
    vercelOrigin(process.env.VERCEL_BRANCH_URL),
    vercelOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL),
  ].filter(Boolean));

  return allowedOrigins.has(origin) ? origin : '';
}

function getRequestOrigin(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!host) return '';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return `${proto}://${host}`;
}

function splitOrigins(value) {
  return String(value || '')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);
}

function vercelOrigin(value) {
  const host = String(value || '').trim();
  if (!host) return '';
  return host.startsWith('http://') || host.startsWith('https://') ? host : `https://${host}`;
}
