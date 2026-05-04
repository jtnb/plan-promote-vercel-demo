const https = require('https');

function requestText(url, method, body = '', redirects = 0) {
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
        const nextBody = nextMethod === 'POST' ? body : '';
        resolve(requestText(nextUrl, nextMethod, nextBody, redirects + 1));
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

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

module.exports = {
  corsHeaders,
  htmlToText,
  requestText,
};
