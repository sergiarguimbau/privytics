// What Google Analytics (gtag.js) asks the browser to send, by consent choice.
//   npm i @playwright/test   (Google Chrome and openssl must be installed)
//   node ga.cjs 3 > results.json
const { start } = require('./catcher.cjs');

const RUNS = Number(process.argv[2] || 3);
const TAG = 'G-0000000000'; // made up
const HOST = 'shop.example'; // reserved name, served by catcher.cjs
const SETTLE = 6000; // the tag holds some events for up to about five seconds before it sends them

const html = (mode, path) => `<!doctype html><html lang="en"><head><title>${path === '/pricing' ? 'Pricing' : 'Contact'} | Example Shop</title><script>
window.dataLayer=[];function gtag(){dataLayer.push(arguments)}
const all=v=>({ad_storage:v,ad_user_data:v,ad_personalization:v,analytics_storage:v});
function loadTag(){const s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id=${TAG}';document.head.append(s);gtag('js',new Date());gtag('config','${TAG}')}
const saved=localStorage.getItem('choice');
gtag('consent','default',all('denied'));if(saved)gtag('consent','update',all(saved));
${mode === 'advanced' ? 'loadTag()' : `if(saved==='granted')loadTag()`};
function choose(v){localStorage.setItem('choice',v);document.getElementById('banner').remove();gtag('consent','update',all(v));${mode === 'advanced' ? '' : `if(v==='granted')loadTag()`}}
</script></head><body><h1>Example Shop</h1><a id="next" href="/contact">Contact</a>
<div id="banner"><p>We use cookies.</p><button id="reject" onclick="choose('denied')">Reject</button><button id="accept" onclick="choose('granted')">Accept</button></div>
<script>if(saved)document.getElementById('banner').remove()</script></body></html>`;

const FULL = ['click', 'event', 'next page', 'reload', 'leave'];
const SCENARIOS = [
  { name: 'advanced, Reject', mode: 'advanced', button: '#reject', steps: FULL },
  { name: 'advanced, Accept', mode: 'advanced', button: '#accept', steps: FULL },
  { name: 'basic, Reject', mode: 'basic', button: '#reject', steps: FULL },
  { name: 'basic, Accept', mode: 'basic', button: '#accept', steps: FULL },
  { name: 'advanced, Reject, page changes without reloading', mode: 'advanced', button: '#reject', steps: ['click', 'view 1', 'view 2', 'view 3', 'leave'] },
];

(async () => {
  let mode;
  let step;
  let log;
  const { browser, stop } = await start({
    isScript: (u) => u.startsWith('https://www.googletagmanager.com/gtag/js?'),
    site: (u) => (u.hostname === HOST ? { body: html(mode, u.pathname) } : null),
    onRequest: ({ kind, method, url, body, headers }) => {
      const u = new URL(url);
      log.push({ step, kind, method, to: u.hostname + u.pathname, ...(kind === 'data' && { fields: Object.fromEntries(u.searchParams), body: body.toString(), browser_headers: Object.fromEntries(['user-agent', 'accept-language', 'referer', 'cookie'].map((h) => [h, headers[h]])) }) });
    },
  });
  const out = { measured: new Date().toISOString(), chrome: browser.version(), runs: [] };
  for (let run = 1; run <= RUNS; run++)
    for (const s of SCENARIOS) {
      mode = s.mode; step = 'load'; log = [];
      const ctx = await browser.newContext({ locale: 'en-GB', ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const cookies = {};
      await page.goto(`https://${HOST}/pricing?utm_source=newsletter`, { referer: 'https://news.example/' });
      await page.waitForTimeout(SETTLE);
      cookies.load = await ctx.cookies();
      for (step of s.steps) {
        if (step === 'click') await page.click(s.button);
        if (step === 'event') await page.evaluate(() => gtag('event', 'brochure_open'));
        if (step === 'next page') await page.click('#next');
        if (step === 'reload') await page.reload();
        if (step.startsWith('view')) await page.evaluate((v) => { history.pushState({}, '', `/${v.replace(' ', '-')}`); document.title = `${v} | Example Shop`; gtag('event', 'page_view', { page_location: location.href, page_title: document.title }); }, step);
        if (step === 'leave') await page.close({ runBeforeUnload: false });
        await new Promise((ok) => setTimeout(ok, step === 'leave' ? 1500 : SETTLE));
        cookies[step] = await ctx.cookies();
      }
      await ctx.close();
      for (const k of Object.keys(cookies)) cookies[k] = cookies[k].map((c) => `${c.name}=${c.value}`);
      out.runs.push({ run, scenario: s.name, requests: log, cookies });
    }
  await stop();
  console.log(JSON.stringify(out, null, 1));
})();
