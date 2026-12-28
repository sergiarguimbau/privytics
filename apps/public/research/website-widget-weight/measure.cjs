// Weighs third-party widgets on an empty page: one new browser profile per load, empty cache.
// Usage: npm i playwright && node measure.cjs [runs=3] ['name;name'] > results.json
// Two counts per load: what Chrome reports per response, and what a local proxy saw on the wire.
const http = require('node:http');
const net = require('node:net');
const { chromium } = require('playwright');

const RUNS = Number(process.argv[2] ?? 3);
const ONLY = process.argv[3]?.split(';');
const WAIT_MS = 15_000;
const PAGE = 'https://blank.example/';

const frame = (src, height = 315) => `<iframe width="560" height="${height}" src="${src}"></iframe>`;
const placeholder = (page, embed, label) => `<a href="${page}" data-embed="${embed}">${label}</a>
<script>
  for (const link of document.querySelectorAll('a[data-embed]')) {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      const frame = document.createElement('iframe');
      frame.src = link.dataset.embed;
      frame.title = link.textContent;
      frame.width = '100%';
      frame.height = 630;
      frame.allow = 'autoplay; fullscreen';
      link.replaceWith(frame);
    });
  }
</script>`;

const YOUTUBE = 'https://www.youtube.com/embed/jNQXAC9IVRw';
const YOUTUBE_NOCOOKIE = 'https://www.youtube-nocookie.com/embed/jNQXAC9IVRw';
const CALENDLY = 'https://calendly.com/calendly-demo/dog-nail-trim-shampoo-small';
const INSTAGRAM = 'https://www.instagram.com/p/CUbHfhpswxt/';

const GROUPS = {
  widget: {
    'YouTube video': frame(YOUTUBE),
    'YouTube video, no-cookie address': frame(YOUTUBE_NOCOOKIE),
    'Vimeo video': frame('https://player.vimeo.com/video/76979871'),
    'Google Maps': frame('https://www.google.com/maps?q=Madrid&output=embed'),
    'OpenStreetMap': frame('https://www.openstreetmap.org/export/embed.html?bbox=-3.71,40.41,-3.69,40.42&layer=mapnik'),
    'Spotify track': frame('https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC', 152),
    'SoundCloud track': frame('https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/293', 166),
    'Facebook page box': frame('https://www.facebook.com/plugins/page.php?href=https%3A%2F%2Fwww.facebook.com%2Ffacebook&tabs=timeline&width=340&height=500', 500),
    'X post': '<blockquote class="twitter-tweet"><a href="https://twitter.com/jack/status/20"></a></blockquote><script async src="https://platform.twitter.com/widgets.js"></script>',
    'Instagram post': `<blockquote class="instagram-media" data-instgrm-permalink="${INSTAGRAM}" data-instgrm-version="14"></blockquote><script async src="https://www.instagram.com/embed.js"></script>`,
    'Google reCAPTCHA (checkbox)': '<div class="g-recaptcha" data-sitekey="6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI"></div><script src="https://www.google.com/recaptcha/api.js" async defer></script>',
    'hCaptcha': '<div class="h-captcha" data-sitekey="10000000-ffff-ffff-ffff-000000000001"></div><script src="https://js.hcaptcha.com/1/api.js" async></script>',
    'Cloudflare Turnstile': '<div class="cf-turnstile" data-sitekey="1x00000000000000000000AA"></div><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async></script>',
    'Google Fonts (one family)': '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap"><p style="font-family:Inter">Hello <b>there</b></p>',
    'Stripe.js': '<script src="https://js.stripe.com/v3/"></script>',
    'Calendly booking form': `<div class="calendly-inline-widget" data-url="${CALENDLY}" style="min-width:320px;height:630px"></div><script src="https://assets.calendly.com/assets/external/widget.js" async></script>`,
  },
  // Made-up site IDs: the script loads, and the vendor drops or refuses the visit.
  analytics: {
    'Google Analytics': `<script async src="https://www.googletagmanager.com/gtag/js?id=G-0000000000"></script><script>window.dataLayer=[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-0000000000');</script>`,
    'Meta pixel': `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','111111111111111');fbq('track','PageView');</script>`,
    // The visit itself is switched off so that Matomo's public demo is not polluted.
    'Matomo': `<script>var _paq=window._paq=[];_paq.push(['setCustomRequestProcessing',function(){return ''}]);_paq.push(['trackPageView']);_paq.push(['enableLinkTracking']);_paq.push(['setTrackerUrl','https://demo.matomo.cloud/matomo.php']);_paq.push(['setSiteId','1']);</script><script async src="https://cdn.matomo.cloud/demo.matomo.cloud/matomo.js"></script>`,
    'Plausible': '<script defer data-domain="blank.example" src="https://plausible.io/js/script.js"></script>',
    'Umami': '<script defer src="https://cloud.umami.is/script.js" data-website-id="00000000-0000-0000-0000-000000000000"></script>',
    'Privytics': `<script>window.op=window.op||function(...a){(window.op.q=window.op.q||[]).push(a)};window.op('init',{apiUrl:'https://api.privytics.com',clientId:'00000000-0000-0000-0000-000000000000',trackScreenViews:true,trackOutgoingLinks:true,trackAttributes:true});</script><script src="https://privytics.com/op1.js" defer async></script>`,
  },
  // Loaded, then clicked: "before" is what every visitor pays, "after" what the ones who click pay.
  placeholder: {
    'Calendly booking form': placeholder(CALENDLY, CALENDLY, 'Book a call'),
    'Calendly own popup link': `<link href="https://assets.calendly.com/assets/external/widget.css" rel="stylesheet"><script src="https://assets.calendly.com/assets/external/widget.js" async></script><a href="" data-embed onclick="Calendly.initPopupWidget({url:'${CALENDLY}'});return false;">Book a call</a>`,
    'Instagram post': placeholder(INSTAGRAM, `${INSTAGRAM}embed/`, 'Show the post'),
    'YouTube video': placeholder('https://www.youtube.com/watch?v=jNQXAC9IVRw', YOUTUBE_NOCOOKIE, 'Play the video'),
  },
  // A second page with the same widget, 15 seconds later, in the same browser.
  secondPage: {},
  // The same video 5,000 pixels down the page, with and without one attribute.
  lazy: {
    'YouTube far down the page': `<div style="height:5000px"></div>${frame(YOUTUBE)}`,
    'YouTube far down the page with loading=lazy': `<div style="height:5000px"></div>${frame(YOUTUBE).replace('<iframe', '<iframe loading="lazy"')}`,
  },
};

for (const name of ['Calendly booking form', 'SoundCloud track', 'YouTube video']) {
  GROUPS.secondPage[name] = GROUPS.widget[name];
}

// Forwards encrypted traffic untouched and adds up the bytes that come back.
function countingProxy() {
  const count = { bytes: 0 };
  const server = http.createServer((_, res) => res.writeHead(502).end());
  server.on('connect', (req, client, head) => {
    const [host, port] = req.url.split(':');
    const upstream = net.connect(Number(port), host, () => {
      client.write('HTTP/1.1 200 OK\r\n\r\n');
      upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });
    upstream.on('data', (chunk) => { count.bytes += chunk.length; });
    upstream.on('error', () => client.destroy());
    client.on('error', () => upstream.destroy());
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done({ server, count })));
}

async function weigh(browser, html, group, shot) {
  const { server, count } = await countingProxy();
  const context = await browser.newContext({
    locale: 'en-GB',
    viewport: { width: 1280, height: 900 },
    proxy: { server: `http://127.0.0.1:${server.address().port}` },
  });
  const page = await context.newPage();
  // Playwright's own page.route() turns the cache off and counts repeated files twice, so use CDP.
  const cdp = await context.newCDPSession(page);
  await cdp.send('Fetch.enable', { patterns: [{ urlPattern: `${PAGE}*` }] });
  const body = Buffer.from(`<!doctype html><html lang="en"><head><title>Empty page</title></head><body>${html}</body></html>`).toString('base64');
  cdp.on('Fetch.requestPaused', ({ requestId }) => cdp.send('Fetch.fulfillRequest', {
    requestId, responseCode: 200, body, responseHeaders: [{ name: 'content-type', value: 'text/html; charset=utf-8' }],
  }));

  const files = [];
  context.on('requestfinished', async (request) => {
    if (request.url().startsWith(PAGE) || !request.url().startsWith('http')) return;
    const response = await request.response().catch(() => null);
    const size = await request.sizes().catch(() => null);
    if (!size) return;
    files.push({ url: request.url(), host: new URL(request.url()).hostname, bytes: size.responseBodySize + size.responseHeadersSize, status: response?.status() });
  });
  const failed = [];
  context.on('requestfailed', (request) => failed.push(`${new URL(request.url()).hostname} ${request.failure()?.errorText}`));

  const snapshot = async () => {
    const storage = [];
    for (const f of page.frames()) {
      // A lazy frame that has not loaded has no address, and evaluate() would wait for it forever.
      if (!f.url()) continue;
      const keys = await f.evaluate(() => Object.keys(localStorage)).catch(() => []);
      storage.push(...keys.map((key) => `${new URL(f.url()).hostname}:${key}`));
    }
    return {
      kb: Math.round(files.reduce((sum, f) => sum + f.bytes, 0) / 1000),
      wireKb: Math.round(count.bytes / 1000),
      requests: files.length,
      hosts: [...new Set(files.map((f) => f.host))].sort(),
      cookies: (await context.cookies()).map((c) => `${c.name} (${c.domain})`).sort(),
      storage: [...new Set(storage)].sort(),
      failed: [...failed],
      largest: [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 5).map((f) => `${Math.round(f.bytes / 1000)} KB ${f.url.split('?')[0].slice(0, 140)}`),
    };
  };

  await page.goto(PAGE);
  await page.waitForTimeout(WAIT_MS);
  const result = await snapshot();
  if (shot) await page.screenshot({ path: shot });
  if (group === 'secondPage') {
    // Files that come from the cache never reach the proxy, so only its count is used here.
    const before = count.bytes;
    await page.goto(`${PAGE}second`);
    await page.waitForTimeout(WAIT_MS);
    result.secondPageWireKb = Math.round((count.bytes - before) / 1000);
  }
  if (group === 'placeholder') {
    await page.click('[data-embed]');
    await page.waitForTimeout(WAIT_MS);
    result.afterClick = await snapshot();
    if (shot) await page.screenshot({ path: shot.replace('.png', '-clicked.png') });
  }
  await context.close();
  server.close();
  return result;
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const results = { date: new Date().toISOString(), browser: `Chrome ${browser.version()}, headless`, waitMs: WAIT_MS, runs: [] };
  for (let run = 1; run <= RUNS; run++) {
    for (const [group, items] of Object.entries(GROUPS)) {
      for (const [name, html] of Object.entries(items)) {
        if (ONLY && !ONLY.includes(name)) continue;
        const shot = process.env.SHOTS && run === 1 ? `${process.env.SHOTS}/${group}-${name.replace(/\W+/g, '-')}.png` : null;
        const r = await weigh(browser, html, group, shot);
        results.runs.push({ run, group, name, ...r });
        console.error(run, group.padEnd(11), name.padEnd(42), `${r.kb} KB, wire ${r.wireKb} KB, ${r.requests} requests, ${r.hosts.length} servers, ${r.cookies.length} cookies${r.afterClick ? `, after click ${r.afterClick.kb} KB` : ''}${r.secondPageWireKb === undefined ? '' : `, second page ${r.secondPageWireKb} KB on the wire`}`);
      }
    }
  }
  await browser.close();
  console.log(JSON.stringify(results, null, 1));
})();
