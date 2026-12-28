// Opens every website of a list once, in a visible Chrome window with an empty profile, waits 8 seconds and clicks nothing.
//   npm install @playwright/test
//   node crawl.cjs sites.csv visit1
// Writes one JSON file per website: cookie names and lifetimes (never their values), the hosts and paths the page asked
// for, Google's consent code, and what the consent tool says about itself (IAB TCF). Plus a screenshot.
const { chromium } = require('@playwright/test');
const fs = require('fs');
const LOCALE = { es: 'es-ES', fr: 'fr-FR', de: 'de-DE', it: 'it-IT', nl: 'nl-NL' };
const sites = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => l.split(','));
const out = process.argv[3]; fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-position=-3000,-3000', '--mute-audio'] });
  const queue = sites.slice();
  const visit = async ([cc, rank, domain]) => {
    const ctx = await browser.newContext({ locale: LOCALE[cc], timezoneId: 'Europe/Madrid', viewport: { width: 1366, height: 850 } });
    const page = await ctx.newPage(); const reqs = [];
    page.on('request', (r) => { try { const u = new URL(r.url()); if (u.protocol.startsWith('http')) reqs.push([u.hostname, u.pathname.slice(0, 80), r.resourceType(), r.method(), (u.searchParams.get('gcs') || '') + '|' + (u.searchParams.get('en') || '')]); } catch {} });
    const rec = { cc, rank: +rank, domain };
    try {
      const open = (url) => page.goto(url, { waitUntil: 'load', timeout: 25000 }).catch((e) => { if (/Timeout/.test(e.message)) return 'slow'; throw e; });
      const res = await open(`https://${domain}`).catch(async () => { await page.waitForTimeout(2000); return open(`https://www.${domain}`); });
      await page.waitForTimeout(8000);
      rec.status = res === 'slow' ? 'slow' : res && res.status();
      rec.url = page.url();
      Object.assign(rec, await page.evaluate(() => new Promise((done) => {
        const text = (document.body && document.body.innerText || '');
        const r = { title: document.title, chars: text.length, tcf: typeof window.__tcfapi === 'function', cookieWord: /cookie|galleta/i.test(text), ls: Object.keys(localStorage).slice(0, 200) };
        if (!r.tcf) return done(r);
        const t = setTimeout(() => done(r), 3000);
        window.__tcfapi('addEventListener', 2, (d) => { clearTimeout(t); r.tcfStatus = d && d.eventStatus; r.gdprApplies = d && d.gdprApplies; r.consents = d && d.purpose && Object.values(d.purpose.consents || {}).filter(Boolean).length; done(r); });
      })).catch((e) => ({ evalError: String(e).slice(0, 100) })));
      rec.frames = (await Promise.all(page.frames().slice(1, 12).map((f) => f.evaluate(() => /cookie|consent|datenschutz|privacidad|vie privée/i.test(document.body.innerText)).catch(() => false)))).some(Boolean);
      rec.cookies = (await ctx.cookies()).map((c) => [c.name, c.domain, c.expires > 0 ? Math.round((c.expires - Date.now() / 1000) / 86400) : 0]);
      await page.screenshot({ path: `${out}/${domain}.jpg`, type: 'jpeg', quality: 35, timeout: 5000 }).catch(() => {});
    } catch (e) { rec.error = String(e.message).split('\n')[0].slice(0, 160); }
    rec.reqs = reqs;
    fs.writeFileSync(`${out}/${domain}.json`, JSON.stringify(rec));
    await ctx.close().catch(() => {});
  };
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) { const s = queue.shift(); await Promise.race([visit(s), new Promise((r) => setTimeout(r, 75000))]).catch(() => {}); } }));
  await browser.close(); process.exit(0);
})();
