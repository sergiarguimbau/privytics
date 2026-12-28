# What Google Analytics sends after Reject

Data for https://privytics.com/blog/google-analytics-after-reject, measured on 28 December 2026 with Chrome 159.0.8154.113 (headless) on macOS, from a connection in the EU.

- `ga.cjs`: the test page (cookie banner, Google's real `gtag.js`, the made-up measurement ID `G-0000000000`) and the visits. Five scenarios: advanced consent mode with Reject and with Accept, basic consent mode with Reject and with Accept, and advanced with Reject on a site that changes page without reloading. `node ga.cjs 3 > results.json`
- `catcher.cjs`: Chrome is told that every host on the internet is this small local server. It serves the page, downloads Google's script file for the browser, and writes down every other request, answering it with an empty 204. Nothing the page sends leaves the computer.
- `results.json`: every request of the three rounds, with its fields, and the cookies after each step.

Needs Node 20 or later, `npm i @playwright/test`, Google Chrome and `openssl`.

## Reading the results

- Requests per full visit (load, click, one event, second page, reload, leave), the same in all three rounds: advanced and Reject 7, advanced and Accept 8, basic and Reject 0, basic and Accept 7. On the page that never reloads: 5.
- One opened page is one request, one event is one request, and leaving a page is one more (`user_engagement`, with the time in `_et`). Clicking Accept sends one extra request in the advanced set-up; clicking Reject sends none.
- Tools that watch requests from inside the browser, such as Playwright's `route`, miss the one sent while a page is closing. That is why the test uses a local server.
- `cid` is the visitor number. After Accept, compare it with the `_ga` cookie.

## Limits

- An account that does not exist has no settings: no enhanced measurement, no email redaction, no Google Ads link.
- The names given to the fields in the article are our reading of values we controlled.
- The script is whatever Google serves on the day. We do not keep a copy here because it is Google's code.
