// What does a website learn when somebody clicks a link to it?
// Two local HTTPS sites, one page per kind of link, one real click each.
//
//   npm i playwright            (or point PLAYWRIGHT at an installed copy)
//   node referrer-test.mjs                Chrome and WebKit, prints a table
//   node referrer-test.mjs listen 8090    only the landing page on http://localhost:8090,
//                                         for links opened from an app (see README.md)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { createRequire } from 'node:module';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const TARGET = 'https://shop.test/pricing';
const TAG = '?utm_source=chatgpt.com';
const CLAUDE_REL = 'noopener noreferrer';

// name, link attributes, Referrer-Policy header of the page with the link, address of the link
const CASES = [
  ['normal link', '', null, TARGET],
  ['new tab, noopener', 'target="_blank" rel="noopener"', null, TARGET],
  ['noreferrer link', 'rel="noreferrer"', null, TARGET],
  ['noopener noreferrer, new tab', `target="_blank" rel="${CLAUDE_REL}"`, null, TARGET],
  ['page policy no-referrer', '', 'no-referrer', TARGET],
  ['page policy origin', '', 'origin', TARGET],
  ['page policy strict-origin', '', 'strict-origin', TARGET],
  ['page policy strict-origin-when-cross-origin', '', 'strict-origin-when-cross-origin', TARGET],
  ['page policy origin, noreferrer link', `rel="${CLAUDE_REL}"`, 'origin', TARGET],
  ['noreferrer link with tag', `rel="${CLAUDE_REL}"`, null, TARGET + TAG],
  ['page policy no-referrer, link with tag', '', 'no-referrer', TARGET + TAG],
  ['noreferrer link with tag, redirect keeps the query', `rel="${CLAUDE_REL}"`, null, `https://shop.test/keep${TAG}`],
  ['noreferrer link with tag, redirect drops the query', `rel="${CLAUDE_REL}"`, null, `https://shop.test/drop${TAG}`],
  ['normal link, redirect drops the query', '', null, `https://shop.test/drop${TAG}`],
  ['normal link to an http address', '', null, 'http://shop.test/pricing'],
];

const landing = '<!doctype html><title>Landing page</title><h1>Landing page</h1>';
let seen = null;

function handler(request, response) {
  const url = new URL(request.url, `https://${request.headers.host}`);
  if (url.pathname === '/favicon.ico') {
    response.writeHead(404).end();
    return;
  }
  if (url.hostname === 'assistant.test') {
    const [, attributes, policy, href] = CASES[Number(url.searchParams.get('case'))];
    const headers = { 'content-type': 'text/html' };
    if (policy) {
      headers['referrer-policy'] = policy;
    }
    response.writeHead(200, headers).end(`<!doctype html><title>Answer</title><a id="link" ${attributes} href="${href}">Our source</a>`);
    return;
  }
  if (url.pathname === '/keep' || url.pathname === '/drop') {
    const query = url.pathname === '/keep' ? url.search : '';
    response.writeHead(301, { location: `/pricing${query}` }).end();
    return;
  }
  seen = { referer: request.headers.referer ?? '', query: url.search, agent: request.headers['user-agent'] };
  response.writeHead(200, { 'content-type': 'text/html' }).end(landing);
}

const listen = (server, port = 0) =>
  new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server.address().port)));

if (process.argv[2] === 'listen') {
  const server = http.createServer((request, response) => {
    handler(request, response);
    if (seen) {
      console.log(JSON.stringify({ path: request.url, referer: seen.referer || '(nothing)', agent: seen.agent }));
      seen = null;
    }
  });
  const port = await listen(server, Number(process.argv[3] ?? 8090));
  console.log(`listening on http://localhost:${port}`);
} else {
  const { chromium, webkit } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
  const dir = mkdtempSync(join(tmpdir(), 'referrer-test-'));
  const [key, cert] = [join(dir, 'key.pem'), join(dir, 'cert.pem')];
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=assistant.test',
    '-addext', 'subjectAltName=DNS:assistant.test,DNS:shop.test', '-keyout', key, '-out', cert], { stdio: 'ignore' });

  const securePort = await listen(https.createServer({ key: readFileSync(key), cert: readFileSync(cert) }, handler));
  // A small proxy sends both names to this computer, so the browser sees two real HTTPS sites.
  const proxy = http.createServer(handler);
  proxy.on('connect', (_request, client) => {
    const upstream = net.connect(securePort, '127.0.0.1', () => {
      client.write('HTTP/1.1 200 OK\r\n\r\n');
      upstream.pipe(client);
      client.pipe(upstream);
    });
    upstream.on('error', () => client.destroy());
    client.on('error', () => upstream.destroy());
  });
  const proxyPort = await listen(proxy);

  const rows = [];
  for (const [name, engine, options] of [['chrome', chromium, { channel: 'chrome' }], ['webkit', webkit, {}]]) {
    const browser = await engine.launch(options);
    const version = browser.version();
    for (const [index, [label, , , href]] of CASES.entries()) {
      const context = await browser.newContext({ ignoreHTTPSErrors: true, proxy: { server: `http://127.0.0.1:${proxyPort}` } });
      const page = await context.newPage();
      await page.goto(`https://assistant.test/c/a-private-chat?case=${index}`);
      seen = null;
      const opened = Promise.race([context.waitForEvent('page'), page.waitForURL('**/pricing*').then(() => page)]);
      await page.click('#link');
      const target = await opened;
      await target.waitForURL('**/pricing*');
      const script = await target.evaluate(() => document.referrer);
      rows.push({ browser: `${name} ${version}`, case: label, link: href, refererHeader: seen.referer, documentReferrer: script, queryLeft: seen.query });
      await context.close();
    }
    await browser.close();
  }
  console.log(['browser', 'case', 'Referer header', 'document.referrer', 'query that arrived'].join('\t'));
  for (const row of rows) {
    console.log([row.browser, row.case, row.refererHeader || '(nothing)', row.documentReferrer || '(nothing)', row.queryLeft || '(nothing)'].join('\t'));
  }
  process.exit(0);
}
