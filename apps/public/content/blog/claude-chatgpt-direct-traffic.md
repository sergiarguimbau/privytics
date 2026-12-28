---
slug: claude-chatgpt-direct-traffic
title: "Claude sent 63 visits. Google Analytics credited it with none"
description: "In SparkToro's test, Claude got no credit. Why its visits, and those from Slack and apps, show as Direct, and how four tools label 14 AI assistants."
date: 2027-02-02
updated: 2026-12-28
tag: Research
---

In [a test that SparkToro published on 14 December 2026](https://sparktoro.com/blog/dark-traffic-study-2026-google-analytics-missed-the-source-of-1-in-5-visits/), volunteers followed links to a test site from 22 platforms. Google Analytics recorded 63 visits from Claude and credited Claude with none of them. ChatGPT got the credit for 78 of its 87.

Unlike visits that [an ad blocker hides](/blog/ad-blockers-analytics-first-party-proxy), these 63 are in the report. They are filed as direct or unknown, where a click goes when it does not say where it came from. We rebuilt the different kinds of click to see which ones lose their label. Then we sent visits from 14 assistants to four analytics tools, to see what each does with a label that survives. One of the four is Privytics, which we make.

![In SparkToro's test, Google Analytics credited Claude with 0 of 63 sessions, Slack with 0 of 31, ChatGPT with 78 of 87 and Perplexity with 57 of 62.](/images/blog/claude-chatgpt-direct-traffic.svg)

## Where the label gets lost

A click can carry two labels. The **referrer** is a line the browser adds: this person came from perplexity.ai. The site they leave can switch it off. The **tag** is text inside the link, such as `?utm_source=chatgpt.com`, and whoever writes the link decides on it. A visit with neither is Direct.

On 28 December 2026 we put 15 kinds of link on a local HTTPS page and clicked each one in Chrome 159 and in WebKit 26.5, the engine behind Safari. Both browsers gave the same answers in three runs.

| The click | What your site is told |
| --- | --- |
| Normal link | The other site's name, not the page |
| Link marked `noreferrer` | Nothing |
| Link on a page with a `no-referrer` policy | Nothing |
| Link from an https page to an http address | Nothing |
| Link opened from a Mac or iPhone app ¹ | Nothing |
| `noreferrer` link that has a tag | The tag |
| The same link, if your redirect drops the tag | Nothing |

¹ An address handed to Chrome for Testing 153 on a Mac and to Safari on a simulated iPhone, the way an app does it. We did not test Android.

An app passes the browser a bare address. No page stands behind it, so there is nothing to name.

## What each service lets through

| Service | What your site is told | How we know |
| --- | --- | --- |
| Claude on the web | Nothing: links marked `noreferrer`, no tag | [Reported](https://natzir.com/en/analytics/ai-traffic-measurability/) by the consultant Natzir Turrado; claude.ai showed our browser a robot check |
| ChatGPT on the web | The tag on the sources it cites, rarely the referrer | Tag [documented by OpenAI](https://web.archive.org/web/20261004224023/https://help.openai.com/en/articles/12627856-publishers-and-developers-faq) ², the rest from Turrado's logs |
| Perplexity, Gemini, Copilot | The site's name | Page policy, measured |
| Slack in the browser | Nothing | Page policy, measured |
| Phone apps of Claude, ChatGPT and Perplexity | Mostly nothing | Reported by Turrado; the makers do not document it |

² Archived copy of 4 October 2026. On 28 December the address led to a different page.

"Measured" means we read the policy each page sends to a visitor who is not signed in. It is the default for the page, and a single link can change it. ChatGPT is the example: its page allows the name, yet Turrado finds that 96% to 99% of tagged ChatGPT visits in his logs arrive without a referrer.

So most visits from ChatGPT keep their name, but they depend on one tag. Turrado reports that links inside the text of a free-plan answer arrive with nothing. When the tag went missing for eight to ten days in October 2026, [ChatGPT fell and Direct rose](/blog/2026-traffic-dates).

## What four tools do with the label

On our [test bench](/blog/same-visits-five-analytics-tools), we sent each tool one visit per assistant with only the referrer and one with only a tag. Four runs gave the same labels. We read them from each tool's database, and for Umami's channels we applied the rule in its source code.

| The visit | Umami 3.5.1 | Plausible CE 3.2.2 | Matomo 6.0.1 | Privytics |
| --- | --- | --- | --- | --- |
| No referrer, no tag (Claude) | Direct | Direct | Direct Entry | Direct / Not set |
| ChatGPT, tag only | Direct ³ | Organic Search | AI Assistants | ChatGPT, type `ai` |
| Perplexity, referrer only | LLM | Organic Search | AI Assistants | Perplexity, type `ai` |
| Gemini, referrer only | LLM | Organic Search, as Google | AI Assistants | Google Gemini, type `ai` |
| Copilot, new address ⁴ | Organic social | Referral | Websites | copilot.com, no type |
| Called AI by referrer, of 14 | 6 | 0 ⁵ | 13 ⁶ | 10 |
| Called AI by tag, of 14 | 0 | 0 ⁵ | 6 | 9 |

³ In the Channels report. The tag is kept and shows in the UTM report. ⁴ copilot.microsoft.com sent us to copilot.com on 28 December 2026. The referrer count below uses the old address, which Umami, Matomo and Privytics recognise. ⁵ This version of the self-hosted Community Edition has no AI channel. Plausible's hosted service [has had one since June 2026](https://plausible.io/changelog); we did not test it. ⁶ All but Kimi. [Matomo's public list](https://github.com/matomo-org/searchengine-and-social-list/blob/master/AIAssistants.yml) has had it since 31 October 2026, but our new installation had not fetched that update yet.

In the first row all four tools say Direct, because the visit arrived with nothing.

The other rows are lists that need upkeep. Umami's channel looks for assistants in the referrer only. Only ChatGPT's tag is a documented one; we chose the other 13, and other names could change the count. Matomo compares the tag with the assistant's address, so `perplexity.ai` is an assistant and `perplexity` is a campaign. The new Copilot address was on none of the lists.

Our own gaps: Privytics does not recognise Duck.ai, Kimi, NotebookLM and Qwen by referrer, or Copilot, Duck.ai, Gemini, NotebookLM and Qwen by the short tags we used. Those visits appear under their address or tag, without the `ai` type. [Our list is public](https://github.com/sergiarguimbau/privytics/blob/privytics/packages/core/src/shared/referrers/index.ts), so you can check whether that has changed.

We did not test Google Analytics. Its AI Assistant channel [is set from the referrer or from the medium `ai-assistant`](https://support.google.com/analytics/answer/9756891?hl=en). The page does not say what happens to a visit that has only `utm_source`.

## What you can do about it

1. **Tag the links you place yourself.** SparkToro counted 396 visits without a source. Of those, 262 came from Vimeo, Twitch, Slack and TikTok, where the person who posts the link can add a tag. Use both parts, for example `?utm_source=slack&utm_medium=referral`: without a medium, Umami's Channels report still said Direct. You cannot tag a link that Claude writes.
2. **Test your redirects.** Open an old address of your site, or the version without www, with `?utm_source=test` at the end. If the tag is gone when the page loads, most ChatGPT visits to that address lose their label too.
3. **Read Direct by landing page.** People type your home page. Hardly anyone types the address of a long article. If a deep page gains Direct visits, a likely reason is a link in a place that says nothing.
4. **Ask new customers.** One optional question at sign-up, "Where did you hear about us?", can give you the name no report will show. Treat the answers as hints.

## If you see googsrc=ai-uk

That one comes from Google. It [adds the parameter](https://developers.google.com/search/docs/monitor-debug/identify-google-search-traffic) when someone in the UK clicks an ordinary link in AI Overviews, AI Mode or the AI features in Discover. When we checked on 28 December 2026, it covered the UK only. All four tools filed our test visit under Google search. Umami, Matomo and Privytics kept the parameter; Plausible CE did not. For other countries, Google points to the generative AI report in Search Console.

## What this does not show

SparkToro measured credit, not popularity. Its result does not mean your Direct is full of Claude visits.

We clicked on our own pages, not inside a signed-in Claude or ChatGPT, and any of these services can change its links at any time. The scripts and full results, with all 14 assistants, are [on GitHub](https://github.com/sergiarguimbau/privytics/tree/privytics/apps/public/research/claude-chatgpt-direct-traffic).

## FAQ

### Does ChatGPT traffic show up as Direct?

Usually not. ChatGPT adds `utm_source=chatgpt.com` to links in its search answers, and all four tools above store it. It becomes Direct when the tag is missing, when a redirect removes it, or when a report looks only at the referrer.

### Can any analytics tool recover visits from Claude?

Not if the click carries neither label. To the website it looks the same as a typed address or a bookmark, so a tool could only guess.
