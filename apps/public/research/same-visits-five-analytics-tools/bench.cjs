// The test page with five trackers, and one small proxy per visitor so that
// every visitor reaches the tools from an IP address of its own.
//
// Paths change the page: /nocookies/ switches Matomo's cookies off, /guard/
// loads Umami, Matomo and Privytics only if the browser does not give itself away.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const { UMAMI_ID, PLAUSIBLE_ID, PRIVYTICS_ID } = process.env;
const PORT = {
  'umami.test': 18001,
  'plausible.test': 18002,
  'matomo.test': Number(process.env.MATOMO_PORT ?? 18003),
  'goat.test': 18004,
  'privytics.test': 3333,
};
const privyticsScript = fs.readFileSync(path.join(__dirname, '../../public/op1.js'));

const UMAMI = `<script defer src="http://umami.test/script.js" data-website-id="${UMAMI_ID}"></script>`;
const PLAUSIBLE = `<script async src="http://plausible.test/js/${PLAUSIBLE_ID}.js"></script>
<script>window.plausible=window.plausible||function(){(plausible.q=plausible.q||[]).push(arguments)},plausible.init=plausible.init||function(i){plausible.o=i||{}};plausible.init()</script>`;
const matomo = (extra) => `var _paq=window._paq=window._paq||[];${extra}_paq.push(['trackPageView']);_paq.push(['enableLinkTracking']);(function(){var u='//matomo.test/';_paq.push(['setTrackerUrl',u+'matomo.php']);_paq.push(['setSiteId','1']);var d=document,g=d.createElement('script'),s=d.getElementsByTagName('script')[0];g.async=true;g.src=u+'matomo.js';s.parentNode.insertBefore(g,s)})();`;
const GOATCOUNTER = `<script data-goatcounter="http://goat.test/count" async src="http://goat.test/count.js"></script>`;
const privytics = (extra) => `<script>window.op=window.op||function(...a){(window.op.q=window.op.q||[]).push(a)};window.op('init',{apiUrl:'http://privytics.test',clientId:'${PRIVYTICS_ID}',trackScreenViews:true,trackOutgoingLinks:true${extra}})</script>
<script src="http://shop.test/op1.js" defer></script>`;

// What a site owner can do today: ask the browser first, then load the tracker.
const GUARDED = `<script>window.isRobot=navigator.webdriver||/headless/i.test(navigator.userAgent)</script>
<script>if(!isRobot){var s=document.createElement('script');s.src='http://umami.test/script.js';s.setAttribute('data-website-id','${UMAMI_ID}');document.head.appendChild(s)}</script>
<script>if(!isRobot){${matomo('')}}</script>
${PLAUSIBLE}
${GOATCOUNTER}
${privytics(',disabled:isRobot')}`;

function trackers(pathname) {
  if (pathname.includes('/guard/')) {
    return GUARDED;
  }
  const noCookies = pathname.includes('/nocookies/');
  return [
    UMAMI,
    PLAUSIBLE,
    `<script>${matomo(noCookies ? "_paq.push(['disableCookies']);" : '')}</script>`,
    GOATCOUNTER,
    privytics(''),
  ].join('\n');
}

const page = (pathname) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${pathname}</title>
${trackers(pathname)}
</head><body><h1>${pathname}</h1><p><a id="next" href="${pathname}/two">Next page</a> <a id="out" href="http://elsewhere.test/">Partner site</a></p>${'<p>Text to read.</p>'.repeat(120)}</body></html>`;

function answerAsShop(url, response) {
  if (url.pathname === '/op1.js') {
    response.writeHead(200, { 'content-type': 'text/javascript' });
    return response.end(privyticsScript);
  }
  if (url.pathname === '/favicon.ico') {
    response.writeHead(404);
    return response.end();
  }
  response.writeHead(200, { 'content-type': 'text/html' });
  return response.end(page(url.pathname));
}

function forward(request, response, url, ip) {
  const headers = { ...request.headers, 'x-forwarded-for': ip, 'x-real-ip': ip, 'x-client-ip': ip };
  delete headers['proxy-connection'];
  const upstream = http.request(
    { host: '127.0.0.1', port: PORT[url.hostname], method: request.method, path: url.pathname + url.search, headers },
    (answer) => {
      response.writeHead(answer.statusCode, answer.headers);
      answer.pipe(response);
    }
  );
  upstream.on('error', () => {
    response.writeHead(502);
    response.end();
  });
  request.pipe(upstream);
}

/** A proxy that adds `ip` to every request it forwards to a tool. */
function proxyFor(firstIp, port = 0) {
  let ip = firstIp;
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, `http://${request.headers.host}`);
    if (url.hostname === 'shop.test') {
      return answerAsShop(url, response);
    }
    if (PORT[url.hostname]) {
      return forward(request, response, url, ip);
    }
    response.writeHead(200, { 'content-type': 'text/html' });
    return response.end('<h1>Elsewhere</h1>');
  });
  return new Promise((ready) => {
    server.listen(port, '127.0.0.1', () =>
      ready({
        server: `http://127.0.0.1:${server.address().port}`,
        setIp: (next) => {
          ip = next;
        },
      })
    );
  });
}

const wait = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));

/** One visitor: a clean browser profile behind its own address. */
async function openVisitor(browser, ip, options = {}) {
  const proxy = await proxyFor(ip);
  const context = await browser.newContext({
    proxy: { server: proxy.server },
    locale: 'en-GB',
    timezoneId: 'Europe/Madrid',
    viewport: { width: 1366, height: 800 },
    ...options,
  });
  const tab = await context.newPage();
  return {
    tab,
    context,
    changeNetwork: proxy.setIp,
    leave: async () => {
      await tab.goto('about:blank').catch(() => undefined);
      await wait(1.5);
      await context.close();
    },
  };
}

module.exports = { openVisitor, proxyFor, wait };
