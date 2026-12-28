// Chrome is told that every host on the internet is this small server. It serves our test page, downloads the
// trackers' own script files for the browser, and writes down every other request, answering it with an empty 204.
// Nothing the page sends can leave the computer, including requests made while a page is closing.
const { chromium } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');

// Chrome's own background traffic, unrelated to the page.
const CHROME_ITSELF = /^(accounts|www|clients\d*|update|optimizationguide-pa|content-autofill|safebrowsing)\.(google|googleapis|gstatic)\.com$|^www\.gstatic\.com$/;

async function start({ isScript, site, onRequest }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catcher-'));
  const [key, cert] = ['key.pem', 'cert.pem'].map((f) => path.join(dir, f));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-subj', '/CN=localhost', '-days', '2'], { stdio: 'ignore' });
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const url = `https://${req.headers.host}${req.url}`;
      const page = site(new URL(url));
      if (page) return res.writeHead(200, page.headers ?? { 'content-type': 'text/html; charset=utf-8' }).end(page.body);
      if (CHROME_ITSELF.test(req.headers.host) && !new URL(url).pathname.startsWith('/g/')) return res.writeHead(204).end();
      const body = Buffer.concat(chunks);
      const script = req.method === 'GET' && isScript(url);
      onRequest({ kind: script ? 'script' : 'data', method: req.method, url, body, headers: req.headers });
      const cors = { 'access-control-allow-origin': req.headers.origin ?? '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type' };
      if (!script) return res.writeHead(204, cors).end();
      const file = await fetch(url, { headers: { 'user-agent': req.headers['user-agent'], 'accept-language': 'en-GB', referer: req.headers.referer ?? '' } });
      res.writeHead(file.status, { ...cors, 'content-type': file.headers.get('content-type') ?? 'text/javascript' }).end(Buffer.from(await file.arrayBuffer()));
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--host-resolver-rules=MAP * 127.0.0.1:${server.address().port}`, '--ignore-certificate-errors', '--disable-quic'] });
  return { browser, stop: async () => { await browser.close(); server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true }); } };
}
module.exports = { start };
