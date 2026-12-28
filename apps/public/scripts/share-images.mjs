// Draws the picture that social networks show for each article (1200 x 630)
// in public/images/blog/share/<slug>.png. Run it by hand after adding or
// renaming an article: `node scripts/share-images.mjs <slug> [<slug>...]`.

import fs from 'node:fs';
import { chromium } from '../../start/node_modules/@playwright/test/index.mjs';

const DIR = 'public/images/blog/share';
const LOGO = fs.readFileSync('public/logo.svg', 'utf8');
const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

const html = (title, tag) => `<!doctype html><style>
  * { box-sizing: border-box; margin: 0 }
  body { width: 1200px; height: 630px; padding: 64px 72px; display: flex; flex-direction: column;
    background: linear-gradient(135deg, #0c6b69, #0a4a49); color: #fff;
    font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif }
  header { display: flex; align-items: center; gap: 18px; font-size: 34px; font-weight: 700 }
  header span { width: 60px; height: 60px; border-radius: 15px; overflow: hidden; background: #fff }
  header svg { width: 100%; height: 100%; display: block }
  h1 { margin: auto 0; font-size: 76px; line-height: 1.08; letter-spacing: -0.025em; text-wrap: balance }
  footer { font-size: 28px; color: #a8e6e0 }
</style><header><span>${LOGO}</span>Privytics</header><h1>${escape(title)}</h1><footer>${tag} · privytics.com/blog</footer>`;

fs.mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const slug of process.argv.slice(2)) {
  const post = fs.readFileSync(`content/blog/${slug}.md`, 'utf8');
  const field = (name) => post.match(new RegExp(`^${name}: "?(.*?)"?$`, 'm'))[1];
  await page.setContent(html(field('title'), field('tag')));
  await page.screenshot({ path: `${DIR}/${slug}.png` });
}
await browser.close();
