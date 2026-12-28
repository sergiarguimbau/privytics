// How far does a daily visitor ID overstate the number of people?
// Uses the test data generator of this repository. It invents every visit, so
// the script knows which person made it, which no analytics tool does.
// Run from the root of the repository, after `bun install`:
//   bun apps/public/research/cookieless-unique-visitors-too-high/count.mjs
import { ARCHETYPES } from '../../../../packages/seed/src/archetypes/index.ts';
import { generate } from '../../../../packages/seed/src/generator.ts';
import { World } from '../../../../packages/seed/src/world.ts';

// The generator's fourth project is a phone app, which has no daily ID to test.
const SITES = {
  website: 'Marketing site',
  ecommerce: 'Online shop',
  saas: 'Product people log in to',
};
const SEEDS = [7, 8, 9];
const PERIODS = [1, 7, 30];
const END = new Date('2026-12-28T23:59:59Z');

// Each visit picks its visitor here: write down who it was and on which UTC day.
let daysByPerson = new Map();
const pick = World.prototype.pick;
World.prototype.pick = function (rng, at) {
  const person = pick.call(this, rng, at);
  const days = daysByPerson.get(person) ?? new Set();
  daysByPerson.set(person, days.add(at.toISOString().slice(0, 10)));
  return person;
};

const nowhere = {
  addEvents() {},
  addAiEvents() {},
  addSession() {},
  addProfiles() {},
  flush: async () => {},
  flushFull: async () => {},
  counts: () => ({ events: 0, aiEvents: 0, sessions: 0, profiles: 0 }),
};

console.log('Invented traffic. "shown" is what a tool with a daily ID reports for the period.\n');
console.log('site                      days seed  people   shown  factor  average day  days x average / people  came on one day only');
for (const [id, name] of Object.entries(SITES)) {
  const archetype = ARCHETYPES.find((candidate) => candidate.id === id);
  for (const days of PERIODS) {
    for (const seed of SEEDS) {
      daysByPerson = new Map();
      await generate(
        { seed, sessionsPerDay: 2000, days, now: END, variance: 1, projects: [{ archetype, projectId: 'p' }] },
        nowhere,
        () => {}
      );
      const people = daysByPerson.size;
      const sets = [...daysByPerson.values()];
      // One ID per person per day: what the tool shows for the whole period.
      const shown = sets.reduce((total, personDays) => total + personDays.size, 0);
      // The average of the daily visitor counts, worked out day by day.
      const calendar = new Set(sets.flatMap((personDays) => [...personDays]));
      const visitorsOn = (day) => sets.filter((personDays) => personDays.has(day)).length;
      const averageDay = [...calendar].reduce((total, day) => total + visitorsOn(day), 0) / days;
      const once = sets.filter((personDays) => personDays.size === 1).length;
      console.log(
        name.padEnd(25), String(days).padStart(4), String(seed).padStart(4),
        String(people).padStart(7), String(shown).padStart(7), (shown / people).toFixed(2).padStart(7),
        averageDay.toFixed(1).padStart(12), ((days * averageDay) / people).toFixed(2).padStart(24),
        `${((100 * once) / people).toFixed(0)}%`.padStart(21)
      );
    }
  }
}
