# 13 people, five analytics tools

The test behind https://privytics.com/blog/same-visits-five-analytics-tools, run on 28 December 2026. The [robots study](../robots-in-analytics) uses the same bench.

One page carries the official snippet of Umami 3.5.1, Plausible Community Edition 3.2.2, Matomo 6.0.1, GoatCounter 2.7.0 and Privytics (commit bee34c1f). A Playwright script plays each visit in the installed Chrome. A small proxy per visitor adds the visitor's IP address as a header, so the addresses never leave the computer.

| Case | What happens | People |
| --- | --- | --- |
| v01 | Opens a page, leaves after 3 seconds | 1 |
| v02 | Reads one page and scrolls to the end, 45 seconds | 1 |
| v03 | Opens two pages | 1 |
| v04 | First in Chrome, then in Safari (Chrome with Safari's name), same address | 1 |
| v05 | Two people, same address, same browser, 2 seconds apart | 2 |
| v06 | The address changes between two pages | 1 |
| v07 | Leaves the tab for 35 minutes, across the top of the hour, then opens a second page | 1 |
| v08 | Clicks a link to another site after 5 seconds | 1 |
| v09 | Sends a "purchase" event after 5 seconds | 1 |
| v10 | Reloads the page twice | 1 |
| v11 | Comes back seconds later in a clean browser, same address | 1 |
| v12 | Do Not Track and Global Privacy Control on | 1 |
| x01 | v09 after 15 seconds | 1 |
| x02 | v08 after 15 seconds | 1 |
| x03 | v06 with Matomo's cookies off | 1 |
| x04 | Two pages, 20 seconds apart, across the top of the hour | 1 |
| x05 | v07 inside one clock hour (the row in the article) | 1 |

Files: `compose.yml` and `init.sql` (the four other tools), `bench.cjs` (page and proxies), `visits.cjs` (the visits), `read.sh` (the counts), `results.txt` (what each tool stored).

## Repeat it

1. Set `BENCH_PASSWORD` and `BENCH_KEY` (64 characters or more) and run `docker compose up -d`. Start Privytics from this repository with its API on port 3333.
2. Create one site in each tool, called `shop.test`. In GoatCounter: `goatcounter db create site -vhost=goat.test`. In Matomo, add `matomo.test` to `trusted_hosts` and `HTTP_X_FORWARDED_FOR` to `proxy_client_headers`.
3. Export the ids of those sites as `UMAMI_ID`, `PLAUSIBLE_ID` and `PRIVYTICS_ID`.
4. `npm install @playwright/test`, then `IP_BLOCK=11 node visits.cjs my-run` and `sh read.sh /my-run`. `read.sh` takes the names of the Privytics database container and project from `PRIVYTICS_DB` and `PRIVYTICS_PROJECT`.

Use another `IP_BLOCK` for each run. A tool takes the same address and browser within half an hour for the same visitor.

## Limits

- Everything runs over plain http on one computer, with one page and few visits. An https version of the bench gave the same counts for v01 to v06 and v08 to v12, once the simulated Safari no longer sent Chrome's client hints. With them, Matomo took v04 for one visitor.
- Settings are the defaults, with two exceptions: GoatCounter's request limit is higher, and Plausible has outbound link tracking on, as its set-up screen suggests.
- `read.sh` reads the databases and repeats each tool's own definition of a bounce. We did not copy the numbers from the dashboards.
- Three earlier runs with another version of the script gave the same counts for v01 to v06 and v08 to v12. They are left out: GoatCounter was not set up correctly in the first two, and the long pauses shared one address.
