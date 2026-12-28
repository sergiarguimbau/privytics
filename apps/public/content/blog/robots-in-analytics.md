---
slug: robots-in-analytics
title: "We sent 120 robots to five analytics tools. 30 fooled every one"
description: "Umami, Plausible, Matomo, GoatCounter and Privytics met the same 120 robots. Which ones they counted as people, why, and how to check your own site."
date: 2027-02-16
updated: 2026-12-28
tag: Research
---

We sent 120 robot visits to a page watched by five analytics tools, all on 28 December 2026. Sixty used the names of known crawlers, such as Googlebot, and no tool counted them. The other sixty were plain Chrome, some better disguised than others, and there the tools part ways: Plausible Community Edition, GoatCounter and Privytics counted 30 as people, Umami and Matomo 50.

Those last 30 are the interesting ones. They got past all five, until Matomo loaded its list of cloud addresses and stopped ten of them.

We make Privytics, and we used this test to improve its robot filter. Its numbers here are from the same day, after that change.

## What we sent and who counted it

Each robot was a real Chrome driven by a program. It opened one page for four seconds and left. We sent ten of each kind, every one with its own IP address, which our test set-up added, and ran the set twice with the same result.

![Robot visits counted as people, of 120 sent. Umami 50, Matomo 50, Plausible Community Edition 30, GoatCounter 30, Privytics 30.](/images/blog/robots-in-analytics.svg)

| Robot, 10 visits each | Umami | Matomo | Plausible CE | GoatCounter | Privytics |
| --- | --- | --- | --- | --- | --- |
| Chrome without a window, under its own name | 0 | 0 | 0 | 0 | 0 |
| The same, with an ordinary Chrome name | 10 | 10 | 0 | 0 | 0 |
| Chrome with a window | 10 | 10 | 0 | 0 | 0 |
| No window, ordinary name, automation flag off | 10 | 10 | 10 | 10 | 10 |
| The same, claiming to be Chrome 79 from 2019 | 10 | 10 | 10 | 10 | 10 |
| With a window, flag off, from an Amazon server address | 10 | 10 ¹ | 10 | 10 | 10 |
| Six crawler names, such as Googlebot and GPTBot (60 visits) | 0 | 0 | 0 | 0 | 0 |
| **Counted as people, of 120** | **50** | **50 ¹** | **30** | **30** | **30** |

¹ 0 and 40 after a new Matomo's first night, when it loads its list of cloud addresses.

The versions were Umami 3.5.1, Plausible Community Edition 3.2.2, Matomo 6.0.1, GoatCounter 2.7.0 and the Privytics code of that day, all with default filters. The [scripts and raw results](https://github.com/sergiarguimbau/privytics/tree/privytics/apps/public/research/robots-in-analytics) are public.

The crawler row is good news with a limit. Those visits were our own Chrome using the crawlers' names, and all five tools have a list of such names. Real AI crawlers seldom reach an analytics tool at all, because [they do not run the page's script](https://plausible.io/docs/bot-traffic-filtering).

## The two signals that give a robot away

**The name.** Every browser introduces itself with a line of text. Chrome without a window, the usual choice for automation, writes `HeadlessChrome` in that line. A tool only has to look for the word.

**The flag.** Browsers have a property called `navigator.webdriver`. The [web standard](https://www.w3.org/TR/webdriver2/#interface) defines it so that a page can know that a program is in control. Playwright, the program that drove our robots, leaves it on unless told otherwise. Only a script in the page can read it, so the tool's own script has to ask.

We read the code of each tool to see what it checks:

| Tool | `HeadlessChrome` in the name | Automation flag | Cloud server address |
| --- | --- | --- | --- |
| Plausible CE | [Yes](https://github.com/plausible/analytics/blob/v3.2.2/lib/plausible/ingestion/event.ex) | [Yes](https://github.com/plausible/analytics/blob/v3.2.2/tracker/src/track.js) | No |
| GoatCounter | [Yes](https://github.com/arp242/isbot/blob/v1.0.0/user_agent.go) | [Yes](https://github.com/arp242/goatcounter/blob/v2.7.0/public/count.js) | Has a list, seldom used ² |
| Matomo | [Yes](https://github.com/matomo-org/matomo/blob/6.0.1/plugins/TrackingSpamPrevention/BrowserDetection.php) | No | Yes, updated daily |
| Umami | [Yes](https://github.com/umami-software/umami/blob/v3.5.1/src/app/api/send/route.ts), with the isbot library | No | No |
| Privytics | [Yes](https://github.com/sergiarguimbau/privytics/blob/privytics/packages/core/src/modules/ingest/src/bots/detect.ts) | [Yes](https://github.com/sergiarguimbau/privytics/blob/privytics/packages/sdks/web/src/index.ts), with the script tag ³ | Makes a note, still counts |

² An ordinary browser name ends [its check](https://github.com/arp242/isbot/blob/v1.0.0/isbot.go) before the address is looked at.

³ This also covers our Next.js and Astro guides, which load the same script. If you bundle the `@openpanel/web` package yourself, it does not ask for the flag yet: use the check further down.

A list of crawler names does not always cover the first signal. The [803 entries that Privytics uses](https://github.com/sergiarguimbau/privytics/tree/privytics/packages/core/src/modules/ingest/src/bots) come from Matomo's open source list, which files headless Chrome under browsers and not under crawlers. So the word needs a check of its own, in Matomo as in Privytics.

## Why hidden automation gets past everybody

Both signals are things the robot says about itself. Change one line of text and one setting, and what reaches the tool is the same request that any Chrome sends.

Even an odd claim passed. Chrome 79 [came out in December 2019](https://chromereleases.googleblog.com/2019/12/stable-channel-update-for-desktop.html) and the current version in our test was 159. No tool found a browser seven years old suspicious.

What is left is the address. A visit from a cloud provider's network is seldom a person at home. We ran a second, fresh Matomo to see this work. It counted all ten visits from Amazon's addresses, and none after we started its nightly update by hand. Plausible's cloud service also [says](https://plausible.io/docs/bot-traffic-filtering) that it filters about 40,800 ranges of data centre addresses and unnatural traffic patterns. Its self-hosted edition, the one we tested, has [basic filtering](https://github.com/plausible/analytics/blob/v3.2.2/README.md) by name and by known spam sources, plus the check of the flag.

Blocking addresses has a cost, says the same Plausible page: some VPN users share those networks, and they disappear too. A robot on a home connection still gets in.

## How to see robots in your own numbers

1. **Open the browser report.** Look for "Headless Chrome" or "Chrome Headless", then for versions that are years old with more than a few visits.
2. **Filter by whatever looks odd**, such as one country, one source or one page, and look at how those visits went. In the four tools that measure it, every robot visit that got through was a bounce of zero seconds. A person who reads one page from top to bottom [can look the same](/blog/same-visits-five-analytics-tools), so take it as a reason to look closer.
3. **Send yourself a robot.** With Chrome installed, this opens your page without a window (on a Mac, replace `google-chrome` with `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`, quotes included):

```bash
google-chrome --headless --timeout=5000 --dump-dom "https://your-site.example/?robot-test"
```

If the visit shows up in your dashboard some minutes later, your tool does not check the name. All five in this test do.

Do not expect your server log to match. Cloudflare says that [60% of the requests for web pages](https://blog.cloudflare.com/radar-2026-year-in-review/) on its network in 2026 came from bots, and many of those never load an analytics script.

## A filter you can add today

If your tool misses one of the two signals, you can check both before it starts. Put this first in the page:

```html
<script>
  window.isRobot = navigator.webdriver || /headless/i.test(navigator.userAgent);
</script>
```

Then load the tool's script only when the answer is no:

```html
<script>
  if (!window.isRobot) {
    var s = document.createElement('script');
    s.src = 'https://your-analytics.example/script.js';
    s.setAttribute('data-website-id', 'YOUR_ID');
    document.head.appendChild(s);
  }
</script>
```

We ran the first three kinds of robot again on a page with this check. Umami and Matomo went from 20 of 30 to none. Ten visits with the flag off were still counted, as they were before.

Plausible, GoatCounter and Privytics with its script tag need no extra check for these three. If your own code calls `new OpenPanel({ ... })` in the browser, add `disabled: window.isRobot` to its options instead. Your own automated tests vanish from the numbers as well, which is usually what you want. Privytics still counts them on `localhost`, so a test can check that the installation works.

## What this test cannot tell you

It shows which robots get in, not how many you have. Ours opened one page and left, while real ones may scroll, click and come back. We tested the self-hosted versions, so a vendor's cloud service may filter more. Filters also change, so check the version you run.

## FAQ

### Does Google Analytics filter robots?

It [excludes known bots](https://support.google.com/analytics/answer/9888366) by default, and Google says that you can neither turn that off nor see how much was removed. We did not test it, because it runs only on Google's servers.

### Do robots cost me money?

They can, if your plan is priced by events or page views and the robots run your tracking script. Each visit that got through in our test used at least one page view. The filter above stops the ones that admit to being robots.
