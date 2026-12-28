# Signups up 50% this week? On a small site, it may be luck

The arithmetic behind https://privytics.com/blog/signups-up-luck, run on 28 December 2026.

- `luck.mjs`: exact binomial probabilities and a seeded simulation of the same question. `node luck.mjs` (Node 18 or later, no packages) prints `results.txt` again, number for number.
- `results.txt`: the output.

The model is the simplest one possible: every visitor signs up with the same chance, and both weeks have the same number of visitors. A change is measured before rounding, exactly 30% counts as "at least 30%", and pairs whose first week had no signups are left out. Real weeks vary more.
