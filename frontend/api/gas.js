const https = require('https');

const GAS_URL = process.env.GAS_URL;

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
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

function requestText(url, method, body, redirects = 0) {
  return new Promise((resolve, reject) => {
    const options = {
      method,
      headers: {},
    };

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
        const nextBody = nextMethod === 'POST' ? body : '';
        resolve(requestText(nextUrl, nextMethod, nextBody, redirects + 1));
        return;
      }

      let text = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        text += chunk;
      });
      response.on('end', () => {
        resolve({
          statusCode: response.statusCode,
          contentType: response.headers['content-type'],
          text,
        });
      });
    });

    request.on('error', reject);
    request.setTimeout(25000, () => {
      request.destroy(new Error('Apps Script request timed out'));
    });

    if (method === 'POST') request.write(body);
    request.end();
  });
}

function htmlToText(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
