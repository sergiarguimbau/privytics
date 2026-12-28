# What 15 website widgets weigh on an empty page

Data for https://privytics.com/blog/website-widget-weight, measured on 28 December 2026.

- `measure.cjs`: opens an empty page with one widget on it, in a new browser profile with an empty cache, and records what was downloaded. `npm i playwright && node measure.cjs 3 > results.json` (needs Google Chrome; about half an hour). `SHOTS=folder` saves a screenshot of each page.
- `results.json`: every load, with the servers, the cookies, the storage entries and the five largest files.
- `table.cjs` and `table.tsv`: the medians. `node table.cjs results.json > table.tsv`

## How it was run

- Chrome 159, headless, driven by Playwright, window of 1280 x 900, from Spain, three runs, 15 seconds per page, nothing clicked. Calendly's own popup link and the second page view were measured right after the rest.
- `kb` is what Chrome reports for each finished response, headers included, compressed as sent. 1 KB is 1,000 bytes, as in Chrome's Network panel.
- `wireKb` is a second count: all the bytes that came back through a local proxy, encryption and connection set-up included, plus about 7 KB of Chrome's own traffic. For widgets over 300 KB it is 3% to 17% higher, except the Instagram post, 27% higher: its page cancels two image downloads, and Chrome's count leaves cancelled downloads out.
- We looked at a screenshot of every widget. The first Calendly address we tried (`calendly-demo/30min`) had no event behind it, so the form only said that the link was not valid; it weighed 4,455 KB. An address that Calendly does not know at all shows a different page, 2,187 KB. The numbers here are from a public demo page on Calendly, with a working calendar.
- The page is served without Playwright's `page.route()`, because that switches the browser cache off and counts a file twice when a widget asks for it twice.

## What to know before you quote a number

- YouTube, Vimeo, maps, posts and players: one public example of each. The pictures in yours will differ.
- reCAPTCHA, hCaptcha and Turnstile: the test keys their makers publish. The box was loaded, not solved.
- Google Analytics and Meta pixel: made-up IDs, so nobody's statistics were touched. Real IDs are heavier. We downloaded the script for 25 real Google Analytics IDs (168 to 204 KB, median 184, without headers). We also loaded 8 real Meta pixels in Chrome with the visit itself blocked: the settings file was 63 to 162 KB, median 106, against 3 KB for the made-up one, and the whole pixel 168 to 267 KB, seven of the eight above 200 KB. We do not publish the IDs.
- Matomo: the script of Matomo Cloud's public demo, with the visit itself switched off. The script of a new self-hosted Matomo 6.0.1 is 22 KB.
- Plausible: the older script that works for any domain. The per-site script on Plausible's own home page is 3.3 KB, headers included. Plausible ignores automated browsers, so its row lacks one small request.
- Second page: Calendly needed 43, 43 and 84 KB, YouTube 66, 71 and 70 KB.
- Stripe.js was 308 KB in two loads and 340 KB in the third.
- Hotjar and Microsoft Clarity send no script without an account, and chat widgets need one too. They were not measured.
