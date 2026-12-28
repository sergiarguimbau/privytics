---
slug: cookieless-unique-visitors-too-high
title: "400 people, 585 visitors: how cookieless analytics can overcount"
description: "Most tools without cookies count a person again on each new day. How far off the monthly number is, which tools do it, and how to work out your own gap."
date: 2027-02-09
updated: 2026-12-28
tag: Guide
---

In December 2023 a Plausible user [wrote](https://github.com/plausible/analytics/discussions/970) that 400 people used their organisation's application, while the dashboard showed 585 unique visitors. That can happen with nothing broken. Most tools without cookies give each visitor an ID that lasts one day, so somebody who comes back tomorrow is counted as a second visitor.

We make Privytics, and it counts this way too. Our guides mention it in a line or two and never said how large the gap gets. Over 30 days of invented traffic, a tool like ours would show between 1.4 and 3.3 times as many visitors as there were people. Further down you can work out the factor for your own site.

## How large the gap gets

Real traffic cannot answer this exactly, because no tool knows for certain who the people are. So we used invented traffic. The generator that fills our test databases knows which invented person makes each visit. On 28 December 2026 we counted those people, and then the visitors that a tool with a daily ID would show.

![Visitors shown for every 100 people in invented traffic. Over one day: 100. Over 30 days: 138 on a marketing site, 158 in an online shop and 327 in a product people log in to.](/images/blog/cookieless-unique-visitors-too-high.svg)

| Invented site | One day | 7 days | 30 days | Came on one day only, in 30 days |
| --- | --- | --- | --- | --- |
| Marketing site | 1.00 | 1.30 | 1.38 | 71% of people |
| Online shop | 1.00 | 1.42 | 1.58 | 62% |
| Product people log in to | 1.00 | 2.27 | 3.27 | 24% |

A factor of 1.38 means that 19,273 people were shown as 26,535 visitors. Two more runs with other random numbers gave almost the same: 1.35 and 1.36, 1.58 and 1.59, 3.22 and 3.26. The [script and results](https://github.com/sergiarguimbau/privytics/tree/privytics/apps/public/research/cookieless-unique-visitors-too-high) are public.

Please do not use these factors for your site. They follow from how often we told the invented people to come back. What does carry over is the pattern: a single day shows no gap, and the more loyal your audience is, the further off the month gets.

## The formula

For any period of 30 days:

**visitors shown ÷ real people = 30 × average daily visitors ÷ monthly visitors**

A tool with a daily ID counts each person once on each day they visit, if they keep to one device and one network. Over 30 days it therefore shows the 30 daily counts added up, which is 30 times the average day. The real people are the monthly visitors, each counted once.

So the factor is the number of different days on which the average person came. It cannot go below 1, when everybody came on one day only, or above 30, when everybody came every day. For the invented marketing site, 30 × 884.5 ÷ 19,273 is 1.38.

A tool with a daily ID cannot give you the monthly number, since that is exactly what it does not know. You need a tool with a longer ID on the same site, such as Google Analytics, Matomo with cookies, or Umami. Take both numbers from that tool and from the same 30 days.

```calculator
visitors
```

Google Analytics even has the ratio ready. Its [Engagement overview report](https://support.google.com/analytics/answer/13391283) shows user stickiness as daily active users divided by monthly active users. Multiply it by 30: a stickiness of 5% means a factor of 1.5, and 20% means 6. It uses only the last day, so read it on a few ordinary days.

Treat the result as an estimate. A cookie misses people who refuse it, and a person with a phone and a laptop counts twice. Safari also [deletes it after 7 days](https://support.google.com/analytics/answer/11397207) without a visit.

## Which tools count this way

This is what each tool's documentation said on 28 December 2026:

| Tool | How long an ID lasts | A person who returns another day |
| --- | --- | --- |
| [Plausible](https://plausible.io/docs/metrics-definitions) | One day | Counted again |
| [Fathom](https://usefathom.com/docs/start/measurement) | One day, to midnight UTC | Counted again |
| [Vercel Web Analytics](https://vercel.com/docs/analytics) | One day | Counted again |
| [PostHog](https://posthog.com/tutorials/cookieless-tracking), cookieless mode | One day | Counted again |
| [Matomo](https://matomo.org/faq/general/how-is-the-visitor-config_id-processed/), cookies off | 24 hours at most | Counted again |
| [Privytics](/blog/what-is-cookieless-analytics) | One day, to midnight UTC | Counted again |
| [GoatCounter](https://www.goatcounter.com/help/sessions) | 8 hours | Counted again |
| [Umami](https://docs.umami.is/docs/environment-variables) | One calendar month, by default | Counted once in that month, if the IP address and the browser stay the same |
| [Simple Analytics](https://docs.simpleanalytics.com/explained/visits-and-entrances) | No ID | Counts visits, not people |
| [Google Analytics](https://support.google.com/analytics/answer/11397207) | A cookie of 2 years by default, 7 days without a visit in Safari | Counted once per browser, while the cookie lasts |

Umami counts closer to people, with two limits. A 30-day range that crosses the first of the month contains two IDs for a regular visitor. And like most of the tools above it makes the ID from the IP address, so a phone that moves from Wi-Fi to the mobile network becomes a second visitor.

The short ID is a choice. It is usually made with a secret that changes every day, and once the old secret is deleted, nobody can link Monday's visitor to Tuesday's, and that includes us. The price is a monthly number that means less than its name says.

## The error in the other direction

Two people in one office with the same browser can share an IP address and a browser name, and so an ID. We sent such a pair to [five tools in a lab test](/blog/same-visits-five-analytics-tools) on 28 December 2026. Umami, Plausible, Matomo, GoatCounter and Privytics all counted one visitor. One person who opened the page in Chrome and then in Safari (simulated) was two visitors in all five. So even a single day is an estimate.

## What the monthly number is still good for

It is good for trends. While people's habits stay the same, so does the factor, and a month with 20% more visitors shown had about 20% more people. Compare periods of the same length, because the factor for 7 days is smaller than for 30.

It is a poor number for two things:

- **Telling a sponsor or an investor how many people you reach.** Give them the average visitors per day, or the visits.
- **A monthly signup rate.** If 300 of 10,000 people sign up, the rate is 3%. With the factor of our invented shop, 1.58, the tool divides by 15,800 visitors and shows 1.9%. Compare it with your own past, and never with a benchmark from a tool that uses cookies.

## The fix for people who sign in

In the invented traffic, the gap was largest in the product people log in to. That is also where it can be closed. Your app knows who is signed in, so it can send your own user ID with each event. In Privytics you do that with `identify()`, and a signed-in person then counts once across days and devices. Pages opened before signing in are still counted by the day. [Matomo](https://matomo.org/guide/reports/user-ids/), PostHog and [Umami](https://docs.umami.is/docs/distinct-ids) accept a user ID too. A user ID is personal data, so decide on your legal basis first. We explain both kinds of ID in [funnels, retention and cohorts without cookies](/blog/funnels-retention-cohorts-without-cookies).

## FAQ

### Are returning visitors wrong too?

Yes, in the opposite direction. A person who comes back on another day looks new, so a tool with a daily ID shows too few returning visitors, or does not offer the number at all.

### Is the number in Google Analytics the right one?

It is wrong in other ways. It counts browsers that accepted a cookie, so people who refuse are missing or estimated, and a person with two devices counts twice. If you are moving away from it, expect [the two numbers to differ](/blog/migrate-from-google-analytics-ga4-cookieless).
