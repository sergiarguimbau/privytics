// usage: node robots.cjs <run name> [kind ...]
// Sends ten visits of each kind of robot to the bench of the other study
// (../same-visits-five-analytics-tools). Each visit opens one page for 4 seconds.
const { chromium } = require('@playwright/test');
const { openVisitor, wait } = require('../same-visits-five-analytics-tools/bench.cjs');

const [run, ...only] = process.argv.slice(2);
const VISITS = 10;
const block = Number(process.env.IP_BLOCK ?? 21);

const HIDE_FLAG = '--disable-blink-features=AutomationControlled';
const OFF_SCREEN = '--window-position=-3000,-3000';
const chromeName = (version) =>
  `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version} Safari/537.36`;
const NORMAL = chromeName('143.0.0.0');
const crawler = (rest) => `Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko${rest}`;

const BROWSERS = {
  headless: { headless: true },
  headlessHidden: { headless: true, args: [HIDE_FLAG] },
  visible: { headless: false, args: [OFF_SCREEN] },
  visibleHidden: { headless: false, args: [OFF_SCREEN, HIDE_FLAG] },
};

// kind: [browser, name it gives (undefined: its own), first two numbers of its address]
const HOME = '83.45';
const AMAZON = '3.120';
const KINDS = {
  'headless-chrome': ['headless', undefined, HOME],
  'headless-normal-name': ['headless', NORMAL, HOME],
  'headless-hidden-flag': ['headlessHidden', NORMAL, HOME],
  'automated-real-chrome': ['visible', undefined, HOME],
  googlebot: ['headlessHidden', `${crawler('; compatible; Googlebot/2.1; +http://www.google.com/bot.html)')} Chrome/143.0.0.0 Safari/537.36`, HOME],
  gptbot: ['headlessHidden', crawler('; compatible; GPTBot/1.3; +https://openai.com/gptbot)'), HOME],
  'chatgpt-user': ['headlessHidden', crawler('); compatible; ChatGPT-User/1.0; +https://openai.com/bot'), HOME],
  claudebot: ['headlessHidden', crawler('; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)'), HOME],
  lighthouse: ['headlessHidden', `${NORMAL} Chrome-Lighthouse`, HOME],
  ahrefs: ['headlessHidden', 'Mozilla/5.0 (compatible; AhrefsSiteAudit/6.1; +http://ahrefs.com/robot/site-audit)', HOME],
  'old-chrome': ['headlessHidden', chromeName('79.0.3945.88'), HOME],
  'cloud-server-address': ['visibleHidden', undefined, AMAZON],
  // The same robots on a page that asks for the flag before it loads a tracker.
  'guard/headless-chrome': ['headless', undefined, HOME],
  'guard/headless-normal-name': ['headless', NORMAL, HOME],
  'guard/automated-real-chrome': ['visible', undefined, HOME],
  'guard/headless-hidden-flag': ['headlessHidden', NORMAL, HOME],
};

(async () => {
  const kinds = only.length ? only : Object.keys(KINDS);
  const open = {};
  let host = 0;
  for (const kind of kinds) {
    const [browserName, userAgent, network] = KINDS[kind];
    open[browserName] ??= await chromium.launch({ channel: 'chrome', ...BROWSERS[browserName] });
    await Promise.all(
      Array.from({ length: VISITS }, async () => {
        const visitor = await openVisitor(open[browserName], `${network}.${block}.${10 + host++}`, userAgent ? { userAgent } : {});
        // The guard goes last in the path so that the case stays first.
        const page = kind.startsWith('guard/') ? `with-${kind.slice(6)}/guard/a` : kind;
        await visitor.tab.goto(`http://shop.test/${run}/b/${page}`);
        await wait(4);
        await visitor.leave();
      })
    );
    console.log(kind, 'done');
  }
  await Promise.all(Object.values(open).map((browser) => browser.close()));
  process.exit(0);
})();
