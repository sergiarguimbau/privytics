// Builds the site once for today and once more for every future article date.
//
// `out/` is the site as it looks today. The pages that a later article adds or
// changes (its own page, the blog index, the sitemap, the feeds, posts that
// link to it) go in `out/_scheduled/<date>/`, and `functions/_middleware.js`
// serves them from that date on. So an article goes live by itself, with no
// build, server or token involved on the day.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const POSTS = 'content/blog';
const OUT = 'out';
const TODAY_BUILD = 'build';
const SCHEDULED = `${OUT}/_scheduled`;
// Next's own .txt files only serve client-side navigation, which this site
// does not use.
const SERVED = /\.(html|xml)$|(^|\/)llms[^/]*\.txt$/;

const today = new Date().toISOString().slice(0, 10);
const dates = [
  ...new Set(
    fs
      .readdirSync(POSTS)
      .map(
        (file) =>
          fs
            .readFileSync(path.join(POSTS, file), 'utf8')
            .match(/^date: "?(\d{4}-\d{2}-\d{2})/m)?.[1]
      )
      .filter((date) => date > today)
  ),
].sort();

const build = (date) =>
  execFileSync('npx', ['next', 'build'], {
    stdio: date === today ? 'inherit' : 'ignore',
    env: { ...process.env, SITE_DATE: date, BUILD_ID: buildId },
  });
// The same id in every build, so that only pages whose content differs differ.
const buildId = Date.now().toString(36);

build(today);
fs.rmSync(TODAY_BUILD, { recursive: true, force: true });
fs.renameSync(OUT, TODAY_BUILD);

const changed = {};
for (const date of dates) {
  build(date);
  changed[date] = fs
    .readdirSync(OUT, { recursive: true })
    .filter((file) => SERVED.test(file))
    .filter((file) => {
      const before = path.join(TODAY_BUILD, file);
      return !(
        fs.existsSync(before) &&
        fs.readFileSync(before).equals(fs.readFileSync(path.join(OUT, file)))
      );
    });
  for (const file of changed[date]) {
    const target = path.join(TODAY_BUILD, '_scheduled', date, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(OUT, file), target);
  }
  console.log(`${date}: ${changed[date].length} pages scheduled`);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.renameSync(TODAY_BUILD, OUT);
fs.mkdirSync(SCHEDULED, { recursive: true });
fs.writeFileSync(`${SCHEDULED}/dates.json`, JSON.stringify(dates));

// Only these addresses run the middleware; the rest stay plain static files.
const include = [
  '/api/*',
  '/_scheduled/*',
  '/hello/*',
  ...new Set(
    Object.values(changed)
      .flat()
      .map((file) => `/${file.replace(/(^index)?\.html$/, '')}`)
  ),
];
const MAX_ROUTES = 100;
if (include.length > MAX_ROUTES) {
  throw new Error(`Cloudflare Pages allows ${MAX_ROUTES} routes, not ${include.length}`);
}
fs.writeFileSync(
  `${OUT}/_routes.json`,
  JSON.stringify({ version: 1, include, exclude: [] }, null, 2)
);
