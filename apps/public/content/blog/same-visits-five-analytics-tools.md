---
slug: same-visits-five-analytics-tools
title: "13 people, five analytics tools: who got the right number?"
description: "We showed the same 13 people to Umami, Plausible, Matomo, GoatCounter and Privytics. They agree on page views, nearly on people, but not on bounces."
date: 2027-01-19
updated: 2026-12-28
tag: Research
---

On 28 December 2026 we acted out 12 cases, with 13 people in all, on a test page that reported to five analytics tools at once. Matomo said 13 visitors, the right number, and it got there with two mistakes that cancel each other out. Umami, Plausible, GoatCounter and Privytics said 14.

On page views all five gave the same answer. On the bounce rate, the four tools that have one put these same visits anywhere between 50% and 73%.

We make Privytics, so we are one of the five being marked here. Comparisons on a live site have a weak spot: nobody knows how many people really came. We wrote the visits down first, then let a program play them in a real Chrome, each case with an IP address of its own.

## How many people did they see?

| What really happened | People | Umami | Plausible | Matomo | GoatCounter | Privytics |
| --- | --- | --- | --- | --- | --- | --- |
| Leaves after 3 seconds | 1 | 1 | 1 | 1 | 1 | 1 |
| Reads one page to the end, 45 seconds | 1 | 1 | 1 | 1 | 1 | 1 |
| Opens two pages | 1 | 1 | 1 | 1 | 1 | 1 |
| One person, first in Chrome, then in Safari | 1 | **2** | **2** | **2** | **2** | **2** |
| Two people in one office, same browser | 2 | **1** | **1** | **1** | **1** | **1** |
| One person whose phone leaves the Wi-Fi between two pages | 1 | **2** | **2** | 1 | **2** | **2** |
| Leaves the tab for 35 minutes, then opens a second page | 1 | 1 | 1 | 1 | 1 | 1 |
| Clicks a link to another site | 1 | 1 | 1 | 1 | 1 | 1 |
| Triggers a "purchase" event on one page | 1 | 1 | 1 | 1 | 1 | 1 |
| Reloads the page twice | 1 | 1 | 1 | 1 | 1 | 1 |
| Comes back seconds later in a clean browser | 1 | 1 | 1 | 1 | 1 | 1 |
| Asks not to be tracked (Do Not Track and Global Privacy Control on) | 1 | 1 | 1 | 1 | 1 | 1 |
| **Total** | **13** | **14** | **14** | **13** | **14** | **14** |

Nine of the twelve rows are right in every tool. Two are wrong in every tool.

**One person with two browsers is two visitors.** A tool that does not ask people to log in recognises a browser, and has no way to know who is holding it. Safari was simulated here, but a phone and a laptop have the same effect.

**Two people in one office can be one visitor.** They share an IP address and use the same version of the same browser. To all five tools the second visit looked like the first person opening the page again.

## The case that splits them

The sixth row is the only one where the tools disagree about people. Somebody reads a page on Wi-Fi, walks out, and opens the next page on mobile data. The IP address has changed.

Umami, Plausible, GoatCounter and Privytics keep no visitor ID in the browser. They work out who is who from the IP address and the browser's name, so a new address makes a new visitor. Matomo leaves a cookie by default and recognised the same person. We repeated the visit with [Matomo's cookies switched off](https://matomo.org/faq/general/faq_157/), and it said two as well.

The cookie follows a person across networks, and it is also the reason a site in the EU [usually has to ask first](/blog/cookieless-analytics-gdpr-cookie-banner).

## Where they really disagree: the bounce

A bounce is a visit that ended before anything else happened. What counts as "anything else" is up to each tool.

![Bounce rate for the same visits: Privytics 73%, Plausible 60%, Umami 57%, Matomo 50%.](/images/blog/same-visits-five-analytics-tools.svg)

| Visit to a single page | Umami | Plausible | Matomo | Privytics |
| --- | --- | --- | --- | --- |
| Leaves after 3 seconds | Bounce | Bounce | Bounce | Bounce |
| Reads to the end for 45 seconds | Bounce | Bounce | Bounce | Bounce |
| Clicks a link to another site after 5 seconds | Bounce | No | No | Bounce |
| The same click after 15 seconds | Bounce | No | No | No |
| Purchase event after 5 seconds | No | No | No | Bounce |
| The same event after 15 seconds | No | No | No | No |

The chart divides the bounces by the visits each tool counted for the first table, with the click and the event after 5 seconds: 11 of 15 in Privytics, 9 of 15 in Plausible, 8 of 14 in Umami and 7 of 14 in Matomo. GoatCounter is missing because it shows no bounce rate.

Look at the second row. A person who read the whole page got the same label as one who left after three seconds, and in all four tools the visit lasted 0 seconds. A tool learns how long a visit lasted from the messages the page sends, and a quiet reader usually sends only the first one. Plausible did notice the reader. It stored about 48 seconds of reading and a scroll depth of 100%, which its pages report shows, but the visit stays a bounce.

The other rows show the rules. Matomo accepts a click on an outside link as a sign of life, and so does Plausible with an option that its set-up screen switches on. Umami does not record that click unless you ask it to. Privytics takes its limit of 10 seconds or a second page [from Google Analytics](https://support.google.com/analytics/answer/12195621), but not its rule that a key event ends the bounce, so a quick click or a quick purchase is still a bounce with us, unless the event carries revenue.

None of these rules is the true one, so "our bounce rate is 60%" says nothing until you add the name of the tool.

## Two surprises from the clock

**A pause of 35 minutes.** Plausible, Matomo and Privytics end a visit after 30 minutes of silence, so that row is one visitor with two visits. GoatCounter waits eight hours and saw one visit. Umami also saw one, for the reason below.

**The top of the hour.** We opened a page at 9:59:47 and a second one 20 seconds later, at 10:00:07. Four tools saw one visit with two pages. Umami saw two visits, both bounces, because its visit number [is built from the clock hour](https://github.com/umami-software/umami/blob/v3.5.1/src/lib/collection-session.ts) whenever a new page loads. Our 35-minute pause stayed inside one clock hour, so it stayed one visit. Played once more across the top of the hour, it became two.

## What to do with this

- **Expect visitors and page views to be close.** If two tools on the same page are far apart on the same day, look for a cause outside the counting: a script that is missing on some pages, [an ad blocker](/blog/ad-blockers-analytics-first-party-proxy), a cookie banner that stops only one of them, or [robots](/blog/robots-in-analytics).
- **Never compare bounce rates from two tools.** That includes your old tool and your new one. Start a fresh baseline on the day you switch.
- **Give readers a way to be seen.** If your page is an article, a menu or a landing page, send an event when somebody reaches the end. An event after 15 seconds ended the bounce in all four tools.
- **Expect errors in both directions.** Offices are undercounted, and people with two devices are counted twice.
- **Decide about Do Not Track yourself.** All five counted that visitor with their default settings.

## How we did it, and what it cannot show

We ran Umami 3.5.1, Plausible Community Edition 3.2.2, Matomo 6.0.1, GoatCounter 2.7.0 and that day's Privytics on one computer with default settings, and read the numbers from their databases with the same rules their dashboards use. Two full runs gave the same table. The [scripts and raw results](https://github.com/sergiarguimbau/privytics/tree/privytics/apps/public/research/same-visits-five-analytics-tools) are public.

The percentages come from visits that we chose to be awkward, so do not expect 50% or 73% on your own site. The test covers one day; what happens when somebody returns tomorrow is [another story](/blog/cookieless-unique-visitors-too-high). Google Analytics is missing because it runs only on Google's servers.

## FAQ

### Which of the five is the most accurate?

For people within one day, Matomo with its cookie, by one case out of twelve. Without the cookie it does as well as the others. For page views there was nothing to choose between them.

### Why does my server log show far more visits?

It counts every request, and many come from robots that never run the analytics script. A tool only hears from browsers that do. Some robots do run it, and [we tested those too](/blog/robots-in-analytics).
