const DEFAULT_UPSTREAM_TIMEOUT_MS = 55000;
const configuredUpstreamTimeoutMs = Number(process.env.GAS_PROXY_TIMEOUT_MS || DEFAULT_UPSTREAM_TIMEOUT_MS);
const UPSTREAM_TIMEOUT_MS = Number.isFinite(configuredUpstreamTimeoutMs) && configuredUpstreamTimeoutMs > 0
  ? configuredUpstreamTimeoutMs
  : DEFAULT_UPSTREAM_TIMEOUT_MS;

async function requestText(url, method, body = '') {
  const init = { method, redirect: 'follow' };
  if (method === 'POST' && body) {
    init.headers = { 'Content-Type': 'text/plain;charset=utf-8' };
    init.body = body;
  }
  init.signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);

  const res = await fetch(url, init);
  const text = await res.text();
  return {
    statusCode: res.status,
    contentType: res.headers.get('content-type') || '',
    text,
  };
}

function htmlToText(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

module.exports = {
  htmlToText,
  requestText,
};
