const GAS_URL =
  process.env.GAS_URL ||
  'https://script.google.com/macros/s/AKfycby7ujgQm2-SmnizZ-xyN8e-4YbXV3GNQcIuWiTYZa52vH0_kXdBMuMs-2S7mc0a6iuXfA/exec';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  try {
    const target = new URL(GAS_URL);

    let init = { method: req.method, redirect: 'follow' };
    if (req.method === 'GET') {
      Object.entries(req.query || {}).forEach(([key, value]) => {
        if (Array.isArray(value)) {
          value.forEach(item => target.searchParams.append(key, item));
        } else if (value !== undefined) {
          target.searchParams.set(key, value);
        }
      });
    } else if (req.method === 'POST') {
      init.headers = { 'Content-Type': 'text/plain;charset=utf-8' };
      init.body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
    } else {
      res.status(405).json({ ok: false, error: 'Method not allowed' });
      return;
    }

    const upstream = await fetch(target.toString(), init);
    const text = await upstream.text();
    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json; charset=utf-8');
    res.send(text);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err.message || 'Apps Script proxy failed',
    });
  }
}
