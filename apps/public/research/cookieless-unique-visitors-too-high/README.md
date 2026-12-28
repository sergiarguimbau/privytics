# 400 people, 585 visitors: how cookieless analytics can overcount

The count behind https://privytics.com/blog/cookieless-unique-visitors-too-high, run on 28 December 2026.

- `count.mjs`: runs the test data generator of this repository (`packages/seed`), writes down which invented person makes each visit, and compares the number of people with the number of IDs that change every day (UTC). After `bun install`, run it from the root of the repository: `bun apps/public/research/cookieless-unique-visitors-too-high/count.mjs`
- `results.txt`: the output for three sites, three periods and three seeds. The article quotes seed 7.

All traffic is invented. How often people return is a setting of the generator (`returningShare` and `retention` in `packages/seed/src/archetypes`), so the factors are examples and not averages of real sites. Every invented person has one device and one network. A real person with two devices gets two IDs in most tools, which makes the gap larger.
