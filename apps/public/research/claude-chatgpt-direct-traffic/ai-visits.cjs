// One visit per AI assistant with only its referrer, one with only a tag, and one with nothing.
// Uses the test bench of ../same-visits-five-analytics-tools (its README says how to start it).
//
//   UMAMI_ID=... PLAUSIBLE_ID=... PRIVYTICS_ID=... node ai-visits.cjs run1
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const { openVisitor, wait } = require('../same-visits-five-analytics-tools/bench.cjs');

const RUN = process.argv[2] ?? 'run1';
const FIRST_ADDRESS = Number(process.argv[3] ?? 1);
const AT_ONCE = 4;

// ChatGPT's tag is the one OpenAI documents. The others are the short names somebody would type.
const ASSISTANTS = {
  chatgpt: ['https://chatgpt.com/', 'chatgpt.com'],
  claude: ['https://claude.ai/', 'claude.ai'],
  copilot: ['https://copilot.microsoft.com/', 'copilot.com'],
  deepseek: ['https://chat.deepseek.com/', 'deepseek'],
  duckai: ['https://duck.ai/', 'duck.ai'],
  gemini: ['https://gemini.google.com/', 'gemini'],
  grok: ['https://grok.com/', 'grok.com'],
  kimi: ['https://www.kimi.com/', 'kimi'],
  metaai: ['https://www.meta.ai/', 'meta.ai'],
  mistral: ['https://chat.mistral.ai/', 'mistral'],
  notebooklm: ['https://notebooklm.google.com/', 'notebooklm'],
  perplexity: ['https://www.perplexity.ai/', 'perplexity'],
  qwen: ['https://chat.qwen.ai/', 'qwen'],
  you: ['https://you.com/', 'you.com'],
};

const visits = Object.entries(ASSISTANTS).flatMap(([name, [referrer, tag]]) => [
  [`${name}/ref`, referrer, ''],
  [`${name}/tag`, undefined, `?utm_source=${tag}`],
]);
visits.push(
  ['copilot-new/ref', 'https://copilot.com/', ''],
  ['notebook-new/ref', 'https://notebook.google.com/', ''],
  ['nothing/none', undefined, ''],
  ['google/ref', 'https://www.google.com/', ''],
  ['googsrc/ref', 'https://www.google.com/', '?googsrc=ai-uk']
);

async function main() {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: false,
    args: ['--window-position=-3000,-3000', '--disable-blink-features=AutomationControlled'],
  });
  let address = FIRST_ADDRESS;
  while (visits.length > 0) {
    await Promise.all(
      visits.splice(0, AT_ONCE).map(async ([path, referer, query]) => {
        const visitor = await openVisitor(browser, `88.10.31.${address++}`);
        await visitor.tab.goto(`http://shop.test/${RUN}/ai/${path}${query}`, { referer });
        await wait(5);
        await visitor.leave();
      })
    );
  }
  await browser.close();
  process.exit(0);
}

main();
