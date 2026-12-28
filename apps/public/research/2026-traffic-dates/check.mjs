// Checks dates.csv against Google's own pages and works out the figures in the article.
// Run with Node 20 or later: node check.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const FEED = 'https://status.search.google.com/incidents.json';
const ANOMALIES = 'https://support.google.com/webmasters/answer/6211453?hl=en';
const RELEASE_NOTES = 'https://support.google.com/analytics/answer/9164320?hl=en';
const DAY = 24 * 60 * 60 * 1000;

const here = (name) => new URL(name, import.meta.url);
const toDay = (value) => new Date(value).toISOString().slice(0, 10);

const [header, ...lines] = fs.readFileSync(here('dates.csv'), 'utf8').trim().split('\n');
const columns = header.split(',');
const rows = lines.map((line) => {
  const cells = line.match(/("[^"]*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, ''));
  return Object.fromEntries(columns.map((name, i) => [name, cells[i]]));
});

// 1. Ranking updates: the release date is in the text of the update when it differs
// from the "begin" field (the December entry begins with its announcement).
const feed = await (await fetch(FEED)).json();
const updates = feed
  .filter((i) => i.service_name === 'Ranking' && i.end?.startsWith('2026'))
  .map((i) => {
    const released = i.updates.map((u) => u.text.match(/^Released.* on (\w+ \d+, \d{4})/)).find(Boolean);
    return {
      name: i.external_desc,
      start: released ? toDay(`${released[1]} UTC`) : toDay(i.begin),
      end: toDay(i.end),
    };
  })
  .filter((u) => u.end >= '2026-01-01')
  .sort((a, b) => a.start.localeCompare(b.start));
fs.writeFileSync(here('ranking-updates-from-feed.json'), `${JSON.stringify(updates, null, 2)}\n`);

const ranking = rows.filter((r) => r.kind === 'ranking');
assert.deepEqual(
  ranking.map(({ start, end }) => ({ start, end })),
  updates.map(({ start, end }) => ({ start, end }))
);
console.log(`Ranking updates in the feed: ${updates.length}, all dates match dates.csv`);

// 2. The dates written on the two help pages.
const pageText = async (url) =>
  (await (await fetch(url)).text()).replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\s+/g, ' ');
const anomalies = await pageText(ANOMALIES);
for (const phrase of [
  'May 13, 2025 until April 27, 2026',
  'clicks were not affected by the error',
  'from May 7 until May 8, 2026',
  'on May 21, 2026',
  'on June 24, 2026',
  'on August 13, 2026',
  'As of May 7, 2026',
  'from April 16 until April 27, 2026',
  'February 28th and March 1st, 2026',
  'November 9 - November 11, 2026',
  'starting from December 5, 2026',
]) {
  assert.ok(anomalies.includes(phrase), `not on the anomalies page any more: ${phrase}`);
}
const notes = await pageText(RELEASE_NOTES);
for (const phrase of ['May 13, 2026 New AI Assistant', 'June 11, 2026 New Source Group', 'September 21, 2026 Hostname filters']) {
  assert.ok(notes.includes(phrase), `not in the GA4 release notes any more: ${phrase}`);
}
console.log('Help pages: every date found');

// 3. Same calendar date in 2025 and 2026: are impressions right in both years?
const [error] = rows;
const isWrong = (day) => day >= error.start && day <= error.end;
const comparable = [];
let days = 0;
for (let t = Date.parse('2026-01-01'); t < Date.parse('2027-01-01'); t += DAY) {
  days += 1;
  const day = toDay(t);
  if (!isWrong(day) && !isWrong(day.replace('2026', '2025'))) {
    comparable.push(day);
  }
}
console.log(`Impressions right in both years: ${comparable.length} of ${days} dates, ${comparable[0]} to ${comparable.at(-1)}`);

// 4. Counting changes that start or fall inside a ranking update.
for (const change of rows.filter((r) => r.kind === 'count' && r !== error)) {
  for (const update of ranking) {
    const end = change.end || change.start;
    if (change.start <= update.end && end >= update.start) {
      console.log(`Overlap: ${change.start} ${change.tool}, ${change.what_changed} | ${update.what_changed}`);
    }
  }
}
