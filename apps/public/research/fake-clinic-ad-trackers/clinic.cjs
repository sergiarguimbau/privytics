// What five common ad and analytics tags try to send from a page about somebody's health.
//   npm i @playwright/test   (Google Chrome and openssl must be installed)
//   node clinic.cjs 3 > results.json
// The page, the clinic and the patient are invented.
const { start } = require('./catcher.cjs');
const { createHash } = require('node:crypto');
const zlib = require('node:zlib');

const RUNS = Number(process.argv[2] || 3);
const ONLY = process.argv[3];
const HOST = 'clinic.example'; // reserved name, served by this script

const EMAIL = 'maria.test@example-patient.com';
const PHONE = '612345678';
const sha = (s) => createHash('sha256').update(s).digest('hex');
// What we planted, and where. A tag "sends" one of these when it appears in a request, plain or hashed.
const PLANTED = {
  'email in the page address': ['planted.address@example-patient.com'],
  'token in the page address': ['sk_fake_token'],
  'page title': ['Hepatitis results for Marisol'],
  'name of the file clicked': ['lab-result-hepatitis-marisol'],
  'text of the button clicked': ['Book hepatitis C treatment'],
  'typed name': ['Marisol Typedname', 'Typedname'],
  'typed email': [EMAIL, sha(EMAIL)],
  'typed phone': [PHONE, sha(PHONE), sha(`34${PHONE}`), sha(`+34${PHONE}`)],
  'typed symptoms': ['Night sweats'],
};
// Hosts and paths of the script files themselves. Everything else is data.
const SCRIPTS = /^https:\/\/(connect\.facebook\.net\/(en_US\/fbevents\.js|signals\/)|snap\.licdn\.com\/|www\.googletagmanager\.com\/gtag\/js|analytics\.tiktok\.com\/i18n\/pixel\/|bat\.bing\.com\/(bat\.js|p\/))/;

const TAGS = {
  meta: `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','111111111111111');fbq('track','PageView');</script>`,
  google: `<script async src="https://www.googletagmanager.com/gtag/js?id=G-0000000000"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-0000000000');</script>`,
  linkedin: `<script>_linkedin_partner_id="111111";window._linkedin_data_partner_ids=window._linkedin_data_partner_ids||[];window._linkedin_data_partner_ids.push(_linkedin_partner_id);</script><script>(function(l){if(!l){window.lintrk=function(a,b){window.lintrk.q.push([a,b])};window.lintrk.q=[]}var s=document.getElementsByTagName("script")[0];var b=document.createElement("script");b.type="text/javascript";b.async=true;b.src="https://snap.licdn.com/li.lms-analytics/insight.min.js";s.parentNode.insertBefore(b,s);})(window.lintrk);</script>`,
  tiktok: `<script>!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};n=document.createElement("script");n.type="text/javascript",n.async=!0,n.src=r+"?sdkid="+e+"&lib="+t;e=document.getElementsByTagName("script")[0];e.parentNode.insertBefore(n,e)};ttq.load('C000000000000000000');ttq.page()}(window,document,'ttq');</script>`,
  microsoft: `<script>(function(w,d,t,r,u){var f,n,i;w[u]=w[u]||[],f=function(){var o={ti:"11111111",enableAutoSpaTracking:true};o.q=w[u],w[u]=new UET(o),w[u].push("pageLoad")},n=d.createElement(t),n.src=r,n.async=1,n.onload=n.onreadystatechange=function(){var s=this.readyState;s&&s!=="loaded"&&s!=="complete"||(f(),n.onload=n.onreadystatechange=null)},i=d.getElementsByTagName(t)[0],i.parentNode.insertBefore(n,i)})(window,document,"script","https://bat.bing.com/bat.js","uetq");</script>`,
};

const results = (tag, method) => `<!doctype html><html lang="en"><head><title>Hepatitis results for Marisol</title>${tag}</head><body><h1>Example clinic, patient area</h1>
<p><a id="file" href="/files/lab-result-hepatitis-marisol.pdf" download>lab-result-hepatitis-marisol.pdf</a></p>
<form action="/thanks" method="${method}"><label>Name <input name="full_name" id="n"></label><label>Email <input type="email" name="email" id="e"></label><label>Phone <input type="tel" name="phone" id="p"></label><label>Symptoms <textarea name="symptoms" id="s"></textarea></label><button type="submit" id="b">Book hepatitis C treatment</button></form></body></html>`;
const thanks = (tag) => `<!doctype html><html lang="en"><head><title>Thank you</title>${tag}</head><body><h1>Thank you</h1></body></html>`;

// Undo URL encoding, base64 and gzip so that nothing hides from the search.
function readable(url, body) {
  const layers = [url];
  if (body) {
    layers.push(body.toString('latin1'));
    if (body[0] === 0x1f && body[1] === 0x8b) layers.push(zlib.gunzipSync(body).toString());
  }
  for (let i = 0; i < layers.length && layers.length < 200; i++) {
    const s = layers[i];
    try { const d = decodeURIComponent(s.replace(/\+/g, ' ')); if (d !== s) layers.push(d); } catch { /* not URL-encoded */ }
    for (const [b64] of s.matchAll(/[A-Za-z0-9+/_-]{24,}={0,2}/g)) {
      const raw = Buffer.from(b64, 'base64');
      if (raw[0] === 0x1f && raw[1] === 0x8b) { try { layers.push(zlib.gunzipSync(raw).toString()); } catch { /* not gzip */ } }
      else if (raw.length && raw.every((c) => c > 8 && c < 127)) layers.push(raw.toString());
    }
  }
  return layers;
}
// Which planted items a request carries, each with the text around it.
function found(layers) {
  const hits = {};
  for (const [item, spellings] of Object.entries(PLANTED))
    for (const text of layers.toReversed()) {
      const at = Math.max(...spellings.map((m) => text.toLowerCase().indexOf(m.toLowerCase())));
      if (at >= 0) { hits[item] ??= text.slice(Math.max(0, at - 60), at + 50); }
    }
  return hits;
}

const pages = (tag, form) => (u) => {
  if (u.hostname !== HOST) return null;
  if (u.pathname.startsWith('/files/')) return { headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment' }, body: '%PDF-1.4' };
  return { body: u.pathname === '/thanks' ? thanks(TAGS[tag]) : results(TAGS[tag], form) };
};

(async () => {
  let run;
  let site = () => null; // Chrome may ask for something of its own before the first visit
  let step;
  let log = [];
  const { browser, stop } = await start({
    isScript: (u) => SCRIPTS.test(u) && Object.keys(found(readable(u))).length === 0,
    site: (u) => site(u),
    onRequest: ({ kind, method, url, body }) => {
      const u = new URL(url);
      const layers = readable(url, body);
      log.push({ step, kind, method, to: u.hostname + u.pathname, planted: found(layers), ...(kind === 'data' && run === 1 && { url: url.slice(0, 2500), body: layers.filter((l) => !l.startsWith('https://')).at(-1)?.slice(0, 3500) }) });
    },
  });
  const out = { measured: new Date().toISOString(), chrome: browser.version(), planted: PLANTED, runs: [] };
  for (run = 1; run <= RUNS; run++)
    for (const tag of Object.keys(TAGS).filter((t) => !ONLY || t === ONLY))
      for (const form of ['post', 'get']) {
        site = pages(tag, form); step = 'page load'; log = [];
        const ctx = await browser.newContext({ locale: 'en-GB', ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
        const page = await ctx.newPage();
        const go = async (name, act) => { step = name; await act(); await new Promise((ok) => setTimeout(ok, name === 'leave' ? 1500 : 6000)); };
        await go('page load', () => page.goto(`https://${HOST}/results?email=planted.address%40example-patient.com&token=sk_fake_token`));
        await go('click on the file', () => page.click('#file'));
        await go('typing', async () => { for (const [box, text] of [['#n', 'Marisol Typedname'], ['#e', EMAIL], ['#p', PHONE], ['#s', 'Night sweats']]) await page.type(box, text, { delay: 30 }); });
        await go('submit', () => page.click('#b'));
        const cookies = (await ctx.cookies()).map((c) => c.name);
        await go('leave', () => page.close({ runBeforeUnload: false }));
        await ctx.close();
        out.runs.push({ run, tag, form, requests: log, cookies });
      }
  await stop();
  console.log(JSON.stringify(out, null, 1));
})();
