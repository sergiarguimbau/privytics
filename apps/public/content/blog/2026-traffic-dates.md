---
slug: 2026-traffic-dates
title: "Google impressions down in 2026? The old numbers were wrong"
description: "Google impressions for 2025 and 2026 can be compared on only 15 dates. What changed in 2026, which number moved, and the order to check."
date: 2027-01-05
updated: 2026-12-28
tag: Guide
---

If your report says Google impressions fell in 2026, take that line out for now. Search Console reported impressions wrongly from 13 May 2025 to 27 April 2026, and Google will not correct the old figures. Only 15 dates, 28 April to 12 May, are right in both years.

An impression means a link to your site appeared in someone's search results. It is not a visit. The error never touched clicks, so nobody lost a visitor to it.

We make an analytics tool, and most of the changes below happened in other companies' products. So each one links to its source, checked on 28 December 2026.

## Only 15 days can be compared

![Search Console impressions were correct in 2025 until 12 May and in 2026 from 28 April. Only the 15 dates from 28 April to 12 May are correct in both years.](/images/blog/2026-traffic-dates.svg)

Google's [list of data anomalies](https://support.google.com/webmasters/answer/6211453?hl=en) says the error also affected click-through rate and average position. It warns that impressions may fall now that it is fixed, so the wrong figures were too high. It does not say by how much. Asked on 3 May whether the past data would stay unfixed, Google's John Mueller [replied "Yes"](https://bsky.app/profile/johnmu.com/post/3mkx7smlf6c25). In the separate report for Discover, Google's feed of suggested articles, 7 and 8 May 2026 had an error of their own, so leave those two dates out there.

Unless you exported them, you can no longer see those 15 days of 2025. Search Console [keeps 16 months of data](https://support.google.com/analytics/answer/13682863?hl=en). On 5 January 2027 that reaches back to early September 2025, and everything it still shows from 2025 is inside the error.

## What changed in 2026, and which number moved

Google's four core updates changed its ranking, and the end of FAQ rich results (questions shown under a search result) changed how pages appear. Those can bring you more or fewer visitors. The other rows only change how something is counted or labelled. "Direct" means visits with no known source.

| Date | What changed | Number that moved | What to do |
| --- | --- | --- | --- |
| 13 May 2025 to 27 Apr 2026 | [Search Console logging error](https://support.google.com/webmasters/answer/6211453?hl=en) | Impressions too high; click-through rate and position wrong | Compare clicks |
| 27 Mar to 8 Apr | [Core update](https://status.search.google.com/incidents/7eTbAa2jWdToLkraZj5y) | Search clicks, up or down | Can be real: see step 4 below |
| From 7 May | [FAQ rich results no longer shown](https://support.google.com/webmasters/answer/6211453?hl=en) | FAQ impressions down | Your markup is not broken |
| 7 and 8 May, 21 May, 24 Jun, 13 Aug | [Discover logging errors](https://support.google.com/webmasters/answer/6211453?hl=en) | Discover clicks and impressions too low | Leave those five days out |
| 13 May | [GA4 adds an AI Assistant channel](https://support.google.com/analytics/answer/9164320?hl=en) | Referral down, AI Assistant up, total unchanged | Add the two together |
| 21 May to 2 Jun | [Core update](https://status.search.google.com/incidents/wdAXJk6LRRihEjpzEeWE) | Search clicks, up or down | Can be real: see step 4 below |
| Early Sep to 28 Sep | [Gemini tags some links, then stops](https://natzir.com/en/analytics/ai-traffic-measurability/) | Gemini up, then down, as visits from its app left Direct and went back | Do not read it as a trend |
| 8 to 15 Oct | [ChatGPT links lose their tag](https://www.linkedin.com/posts/cedrichuesler_relieved-it-was-a-bug-chatgpt-is-tagging-share-7516558430854152192-vTAO/) | ChatGPT down, Direct up | Add the two together |
| 9 to 11 Nov | [Error in Search Console's generative AI report](https://support.google.com/webmasters/answer/6211453?hl=en) | Impressions in that report too low | Leave those three days out |
| 10 to 24 Nov | [Core update](https://status.search.google.com/incidents/WLxcJyC6jMWMfryxsKMc) | Search clicks, up or down | Can be real: see step 4 below |
| 2 to 18 Dec | [Core update](https://status.search.google.com/incidents/AXrqxXXdtSjj3672ux7X) | Search clicks, up or down | Can be real: see step 4 below |
| From 5 Dec | [Search Console sorts branded queries differently](https://support.google.com/webmasters/answer/6211453?hl=en) | Clicks and impressions with the branded filter down | Compare all queries |

The smaller ones are in the [full list](https://github.com/sergiarguimbau/privytics/tree/privytics/apps/public/research/2026-traffic-dates): a gap in job listings, two days missing from some bulk exports, renamed source platforms in GA4, a Discover update and five spam updates.

## Four cases where two things happened at once

A counting change is easy to miss when it lands on top of a ranking update. In 2026 that happened four times inside Google's own tools: on 21 May, 24 June (a spam update), 10 November and 5 December.

The whole March core update also falls inside the impressions error. If someone shows you an impressions chart to prove what that update did, ask for the clicks.

## The order to check

1. **Compare clicks for the same weeks in both years.** Search Console still has them from early September 2025. If clicks held and only impressions fell, stop there: you did not lose those visitors.
2. **Compare those clicks with your analytics.** If clicks held but visits from Google fell, look at your own tracking: a new [consent banner](/blog/google-consent-mode-v2-alternative), pages without the tag, [a change of tool](/blog/migrate-from-google-analytics-ga4-cookieless), or a GA4 [hostname filter](https://support.google.com/analytics/answer/9164320?hl=en), which has existed only since June.
3. **Look for one channel falling while another rises.** That is usually a label. Cedric Huesler of Adobe [compared 9 to 13 October with the week before](https://www.linkedin.com/posts/cedrichuesler_chatgpt-didnt-stop-sending-visitors-it-share-7515970264514400256-RRow/) on about 500 pages where ChatGPT brought at least 5% of visits. ChatGPT fell by 31,000 visits a day and Direct rose by 26,000. Any tool that relies on the tag in the link, `utm_source=chatgpt.com`, was affected, ours included. Some assistants [never say where the visit came from](/blog/claude-chatgpt-direct-traffic).
4. **If clicks fell, check the core updates.** Google [advises](https://developers.google.com/search/docs/ranking/core-updates) waiting a full week after an update ends, then comparing with a week before it began. The December update finished on 18 December, so the first full week after it was Christmas week. Judge it on a normal week in January, unless the next update (see the last question below) has started by then.
5. **If clicks fell and no date fits, the loss is probably real.** Nothing on this page explains it. Say that in the report instead of picking the nearest date.

## A note you can paste into the report

> Impressions, click-through rate and average position are left out of the comparison between 2025 and 2026. Google reported them wrongly from 13 May 2025 to 27 April 2026 and will not correct the old figures. Clicks were not affected, so we compare clicks.

## What we could not confirm

The Google dates come from Google. The other two do not come from the companies involved. Huesler says OpenAI told him the missing tag was a bug; OpenAI's own [release notes](https://help.openai.com/en/articles/6825453-chatgpt-release-notes) for October do not mention it. The consultant Natzir Turrado, who published figures from his server logs, puts the ChatGPT gap at 7 to 16 October. The Gemini dates are his too, and he gives no exact first day; Huesler [saw the tag for 11 days](https://www.linkedin.com/posts/cedrichuesler_for-11-days-in-september-gemini-tagged-its-activity-7516660755103002625-MAwd), up to 28 September. Mark the wider ranges if you want to be safe.

GA4's note is dated 13 May, but it does not say whether older visits were moved to the new channel. Look for the first day your own AI Assistant line is above zero.

## FAQ

### Did Google's AI answers take my clicks?

These dates cannot tell you. Search Console's API now gives [clicks and impressions from generative AI features](https://developers.google.com/search/blog/2026/12/search-console-api-ai-platforms), but only back to 18 May 2026, so there is no 2025 to compare with.

### Is another core update coming?

Yes. On 16 December Google [announced one for January 2027](https://status.search.google.com/incidents/fU879N8NogSGvAqh2dqp). It had no start date when we checked on 28 December 2026. If your report includes January, look at that page first.
