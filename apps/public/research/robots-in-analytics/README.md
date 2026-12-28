# Which robots do five analytics tools count as people?

The test behind https://privytics.com/blog/robots-in-analytics, run on 28 December 2026.

Ten visits of each kind of robot, sent to one page that reports to Umami 3.5.1, Plausible Community Edition 3.2.2, Matomo 6.0.1, GoatCounter 2.7.0 and Privytics. All are self-hosted on one computer with their default filters.

- `robots.cjs`: the robots, as a Playwright script that drives the installed Chrome.
- `results.txt`: what each tool stored, for every run.

It uses the bench of [the study next to it](../same-visits-five-analytics-tools): start that one first, then

```sh
IP_BLOCK=21 node robots.cjs my-run
sh ../same-visits-five-analytics-tools/read.sh /my-run/b
```

Privytics was measured twice that day. Runs w1 to w3 used commit bee34c1f, which checked only the list of crawler names. We then added the two checks that the article describes (`HeadlessChrome` in the name, and `navigator.webdriver`), and runs w4 and w5 measured Privytics again. The article shows the second measurement. The other four tools did not change in between.

Use another `IP_BLOCK` for each run. A tool takes the same address and browser within half an hour for the same visitor.

Things to know before you trust the numbers:

- The robots with crawler names are this same Chrome using those names. The addresses, Amazon's included, exist only in a header that the bench adds.
- Matomo blocks cloud addresses by default, but a new installation has an empty list until its first nightly task. The last block of `results.txt` shows a second Matomo before and after that task, which we started by hand.
- The bench has no database of address owners, so the note that Privytics can add for hosting companies never appears here. That note does not change what is counted.
- GoatCounter runs with a higher request limit than its default, because ten visitors arrive at once.
- Three earlier runs with another version of the script gave the same table, except for one visit of ten that Umami did not record. They are left out because they used some addresses more than once.
- Two runs of an https version of the bench gave the same table, with two gaps. Plausible received nothing in the first, because of a wrong address in our set-up. In the second, Umami recorded 2 of the 10 visits of the visible Chrome, probably because the browser closed before the request left.
