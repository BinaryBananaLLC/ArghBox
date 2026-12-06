// A fake webhook receiver for the notification tests: records every request and answers 200 "ok".
// A path that starts with /fail answers 500 "nope". It is a separate Node server, so PHP never calls back
// into its own single-threaded php -S (SPEC section 1).
//
//   const hook = await startFakeHook();
//   hook.url                       'http://127.0.0.1:PORT'
//   await hook.waitFor(3)          resolves with the first 3 requests: [{method, url, headers, body, json}]
//   hook.requests                  everything so far
import http from 'node:http';

export function startFakeHook() {
  const requests = [];
  const waiters = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let json = null;
      try { json = JSON.parse(raw); } catch { /* not JSON */ }
      requests.push({ method: req.method, url: req.url, headers: req.headers, body: raw, json });
      const fail = req.url.startsWith('/fail');
      res.writeHead(fail ? 500 : 200, { 'Content-Type': 'text/plain' });
      res.end(fail ? 'nope' : 'ok');
      for (const w of waiters.splice(0)) w();
    });
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${server.address().port}`;
      resolve({
        url,
        requests,
        /** Wait until at least n requests arrived (fails after `ms`). */
        async waitFor(n, ms = 8000) {
          const end = Date.now() + ms;
          while (requests.length < n) {
            if (Date.now() > end) throw new Error(`expected ${n} webhook requests, got ${requests.length}`);
            await new Promise((r) => { waiters.push(r); setTimeout(r, 100); });
          }
          return requests.slice(0, n);
        },
        stop: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
      });
    });
  });
}
