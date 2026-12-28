// How often do weekly signups move by 30% or 50% when nothing has changed?
// Exact binomial arithmetic, then the same question put to a simulation.
// Run: node luck.mjs > results.txt   (Node 18 or later, no packages, under a minute)
//
// Rules:
// - Every visitor signs up with the same chance, independently of the others.
// - Both weeks have the same number of visitors.
// - Change = (this week - last week) / last week, before any rounding.
//   Exactly 30% counts as "at least 30%". The comparison uses whole numbers.
// - Pairs of weeks whose first week had no signups are left out: the change
//   has no value there.

const RATE = 0.03;
const VISITORS = [250, 1000, 2500, 4000, 10000];
const SIZES = [30, 50, 100];
const SIMULATED_PAIRS = 500_000;

/** Chance of 0, 1, 2 ... n signups. */
function binomial(n, p) {
  const chances = [];
  let log = n * Math.log1p(-p);
  for (let k = 0; k <= n; k++) {
    chances.push(Math.exp(log));
    log += Math.log((n - k) / (k + 1)) + Math.log(p / (1 - p));
  }
  return chances;
}

const atLeastUp = (percent) => (before, now) => 100 * now >= (100 + percent) * before;
const atLeastDown = (percent) => (before, now) => 100 * now <= (100 - percent) * before;
const either = (percent) => (before, now) =>
  atLeastUp(percent)(before, now) || atLeastDown(percent)(before, now);

/** Exact chance that two weeks compare as `test` asks. */
function chance(n, p, test, pNow = p) {
  const first = binomial(n, p);
  const second = binomial(n, pNow);
  let hit = 0;
  for (let a = 1; a <= n; a++) {
    if (first[a] < 1e-15) continue;
    for (let b = 0; b <= n; b++) {
      if (second[b] >= 1e-15 && test(a, b)) hit += first[a] * second[b];
    }
  }
  return hit / (1 - first[0]);
}

/** Smallest count that at least `share` of weeks stay at or under. */
function quantile(n, p, share) {
  let sum = 0;
  const chances = binomial(n, p);
  for (let k = 0; k <= n; k++) {
    sum += chances[k];
    if (sum >= share) return k;
  }
  return n;
}

// mulberry32: a seeded generator, so that every run prints the same numbers.
let state = 20261228;
function random() {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Signups in one simulated week: jumps from one signup to the next. */
function week(n, p) {
  let signups = 0;
  let visitor = 0;
  for (;;) {
    visitor += 1 + Math.floor(Math.log(1 - random()) / Math.log1p(-p));
    if (visitor > n) return signups;
    signups++;
  }
}

const percent = (x) => `${(100 * x).toFixed(1)}%`.padStart(7);

// The chart in the article: the first eight weeks out of the generator.
const chart = Array.from({ length: 8 }, () => week(250, RATE));
console.log('Eight simulated weeks in a row, 250 visitors each, nothing changed:');
console.log(
  chart
    .map((now, i) => (i ? `${now} (${now >= chart[i - 1] ? '+' : ''}${Math.round(100 * (now / chart[i - 1] - 1))}%)` : now))
    .join(', '),
  '\n'
);

console.log(`Signup rate ${100 * RATE}% in both weeks. Change against the week before.\n`);
console.log('visitors  change       exact     up   down  simulated');
for (const n of VISITORS) {
  const pairs = [];
  for (let i = 0; i < SIMULATED_PAIRS; i++) pairs.push([week(n, RATE), week(n, RATE)]);
  const usable = pairs.filter(([before]) => before > 0);
  for (const size of SIZES) {
    const simulated = usable.filter(([a, b]) => either(size)(a, b)).length / usable.length;
    console.log(
      String(n).padStart(8),
      `${size}% or more`.padStart(12),
      percent(chance(n, RATE, either(size))),
      percent(chance(n, RATE, atLeastUp(size))),
      percent(chance(n, RATE, atLeastDown(size))),
      percent(simulated)
    );
  }
}

console.log('\nThe average number of signups matters, not the visitors: 1,000 visitors at 0.75% also average 7.5.');
for (const size of [30, 50]) {
  console.log(`  ${size}% or more:`, percent(chance(1000, 0.0075, either(size))));
}

console.log('\nA week without a single signup, at 3%:');
for (const n of [100, 250]) {
  console.log(`  ${n} visitors: once in ${Math.round(1 / binomial(n, RATE)[0])} weeks`);
}

console.log('\nThe range that holds at least 9 of 10 unchanged weeks:');
console.log('visitors  average  from  to   against the average');
for (const n of VISITORS) {
  const average = n * RATE;
  const [low, high] = [quantile(n, RATE, 0.05), quantile(n, RATE, 0.95)];
  const inside = binomial(n, RATE).slice(low, high + 1).reduce((a, b) => a + b, 0);
  console.log(
    String(n).padStart(8), String(average).padStart(8), String(low).padStart(5), String(high).padStart(4),
    ` ${percent(low / average - 1)} to ${percent(high / average - 1)}  (holds ${percent(inside).trim()})`
  );
}

console.log('\nSmallest rise that an unchanged site reaches in fewer than 1 week in 20:');
for (const n of VISITORS) {
  let size = 1;
  while (chance(n, RATE, atLeastUp(size)) >= 0.05) size++;
  console.log(String(n).padStart(8), `+${size}%`, percent(chance(n, RATE, atLeastUp(size))));
}

// Real weeks also differ from each other. An invented example of that: the
// signup rate itself is drawn anew each week, anywhere from 2.4% to 3.6%.
console.log('\nSame question when the rate wobbles between 2.4% and 3.6% (simulated):');
for (const n of VISITORS) {
  const wobbly = () => week(n, 0.024 + 0.012 * random());
  const pairs = Array.from({ length: SIMULATED_PAIRS }, () => [wobbly(), wobbly()]);
  const usable = pairs.filter(([before]) => before > 0);
  const share = (size) => usable.filter(([a, b]) => either(size)(a, b)).length / usable.length;
  console.log(String(n).padStart(8), '30% or more', percent(share(30)), '  50% or more', percent(share(50)));
}

console.log('\nThe worked example: four weeks of 250 visitors, believe it at 40 signups or more');
for (const p of [0.03, 0.045, 0.06]) {
  const reached = 1 - binomial(1000, p).slice(0, 40).reduce((a, b) => a + b, 0);
  console.log(`  true rate ${(100 * p).toFixed(1)}%, average ${1000 * p}: reaches 40 in ${percent(reached).trim()} of cases`);
}

console.log('\nVisitors needed in each period to notice a real rise (5% level, two-sided, 80% power):');
for (const to of [0.036, 0.045, 0.06]) {
  const needed = ((1.959964 + 0.841621) ** 2 * (RATE * (1 - RATE) + to * (1 - to))) / (to - RATE) ** 2;
  console.log(`  3% to ${(100 * to).toFixed(1)}%: ${Math.ceil(needed)}`);
}
