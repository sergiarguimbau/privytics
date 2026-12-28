# 2026 dates that moved traffic numbers

Data for https://privytics.com/blog/2026-traffic-dates, checked on 28 December 2026.

- `dates.csv`: each date, the number that moved, the direction and the source. `kind` is `count` when only the counting or the label changed, `ranking` when Google changed its ranking, and `results page` when Google changed what it shows.
- `check.mjs`: compares the file with Google's status feed, its Search Console anomalies page and the GA4 release notes, counts the dates on which impressions were unaffected in both 2025 and 2026, and lists the overlaps. Run it with `node check.mjs` (Node 20 or later, no packages). It stops with an error if Google changes a date or removes an entry.
- `results.txt`: its output on 28 December 2026.
- `ranking-updates-from-feed.json`: the ranking updates it read from the feed.

Not checked by the script, because the sources are not Google: the ChatGPT dates (a post by an Adobe employee) and the Gemini dates (server logs published by a consultant; the start is approximate, and [a second source](https://www.linkedin.com/posts/cedrichuesler_for-11-days-in-september-gemini-tagged-its-activity-7516660755103002625-MAwd) saw only 18 to 28 September). That Google will not correct the old impressions comes from [a reply by a Google employee](https://bsky.app/profile/johnmu.com/post/3mkx7smlf6c25) on 3 May 2026.

Left out: a gap in Search Console's generative AI report from 13 to 17 August, because Google restored the data, and GA4's new label for imported offline events of 7 December, because it does not touch website visits.

Google removes entries from the anomalies page after some months, so the script will stop working at some point in 2027.
