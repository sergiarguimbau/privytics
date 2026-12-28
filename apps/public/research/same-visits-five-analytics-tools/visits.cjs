// usage: node visits.cjs <run name> [visit ...]
// Plays the visits listed in README.md. Without names it plays all
// but the slow ones (v07, x04, x05).
const { chromium } = require('@playwright/test');
const { openVisitor, wait } = require('./bench.cjs');

const [run, ...only] = process.argv.slice(2);
const SLOW = ['v07', 'x04', 'x05'];
const PAUSE_SECONDS = 35 * 60;
const AT_ONCE = 3;
const SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15';
// People do not have the automation flag, so the browser that plays them hides it.
const AS_A_PERSON = [
  '--disable-blink-features=AutomationControlled',
  '--window-position=-3000,-3000',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
];

const block = Number(process.env.IP_BLOCK ?? 11);
let host = 10;
const nextIp = () => `81.32.${block}.${host++}`;

const purchase = (tab) =>
  tab.evaluate(() => {
    umami.track('purchase');
    plausible('purchase');
    _paq.push(['trackEvent', 'shop', 'purchase']);
    goatcounter.count({ path: `${location.pathname}/purchase`, title: 'purchase', event: true });
    op('track', 'purchase');
  });

async function visit(browser, name, seconds, during) {
  const visitor = await openVisitor(browser, nextIp());
  await visitor.tab.goto(`http://shop.test/${run}/${name}`);
  await wait(seconds);
  await during?.(visitor);
  await visitor.leave();
}

const secondPage = async ({ tab }) => {
  await tab.click('#next');
  await wait(4);
};
const outsideLink = async ({ tab }) => {
  await tab.click('#out');
  await wait(3);
};
const purchaseAndWait = async ({ tab }) => {
  await purchase(tab);
  await wait(2);
};
const changeNetworkThenSecondPage = async (visitor) => {
  visitor.changeNetwork(nextIp());
  await secondPage(visitor);
};

async function sameAddressTwice(browser, name, optionsOfEach, gap) {
  const ip = nextIp();
  await Promise.all(
    optionsOfEach.map(async (options, i) => {
      await wait(i * gap);
      const visitor = await openVisitor(browser, ip, options);
      await visitor.tab.goto(`http://shop.test/${run}/${name}`);
      await wait(5);
      await visitor.leave();
    })
  );
}

const visits = {
  v01: (b) => visit(b, 'v01', 3),
  v02: (b) =>
    visit(b, 'v02', 2, async ({ tab }) => {
      await tab.mouse.move(400, 400);
      for (let i = 0; i < 45; i++) {
        await tab.mouse.wheel(0, 180);
        await wait(1);
      }
    }),
  v03: (b) => visit(b, 'v03', 4, secondPage),
  v04: (b) => sameAddressTwice(b, 'v04', [{}, { userAgent: SAFARI }], 8),
  v05: (b) => sameAddressTwice(b, 'v05', [{}, {}], 2),
  v06: (b) => visit(b, 'v06', 8, changeNetworkThenSecondPage),
  v07: (b) => visit(b, 'v07', PAUSE_SECONDS, secondPage),
  v08: (b) => visit(b, 'v08', 5, outsideLink),
  v09: (b) => visit(b, 'v09', 5, purchaseAndWait),
  v10: (b) =>
    visit(b, 'v10', 3, async ({ tab }) => {
      await tab.reload();
      await wait(3);
      await tab.reload();
      await wait(3);
    }),
  v11: (b) => sameAddressTwice(b, 'v11', [{}, {}], 9),
  v12: async (b) => {
    const visitor = await openVisitor(b, nextIp(), { extraHTTPHeaders: { DNT: '1', 'Sec-GPC': '1' } });
    await visitor.tab.addInitScript(() => {
      Object.defineProperty(navigator, 'doNotTrack', { get: () => '1' });
      Object.defineProperty(navigator, 'globalPrivacyControl', { get: () => true });
    });
    await visitor.tab.goto(`http://shop.test/${run}/v12`);
    await wait(5);
    await visitor.leave();
  },
  // Extra cases that explain the table.
  x01: (b) => visit(b, 'x01', 15, purchaseAndWait),
  x02: (b) => visit(b, 'x02', 15, outsideLink),
  x03: (b) => visit(b, 'x03/nocookies/a', 8, changeNetworkThenSecondPage),
  // Start this one 10 seconds before the clock strikes the hour.
  x04: (b) => visit(b, 'x04', 20, secondPage),
  // Start this one early in the hour: the pause must end before the next one.
  x05: (b) => visit(b, 'x05', PAUSE_SECONDS, secondPage),
};

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: false, args: AS_A_PERSON });
  const names = only.length ? only : Object.keys(visits).filter((name) => !SLOW.includes(name));
  while (names.length) {
    await Promise.all(names.splice(0, AT_ONCE).map((name) => visits[name](browser).then(() => console.log(name, 'done'))));
  }
  await browser.close();
  process.exit(0);
})();
