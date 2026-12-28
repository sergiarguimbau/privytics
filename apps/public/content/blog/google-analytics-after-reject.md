---
slug: google-analytics-after-reject
title: "You clicked Reject. Here is what Google Analytics can still send"
description: "We clicked Reject on a test page. In one of Google's two set-ups, the page address, the title and the time spent still went out, without a cookie."
date: 2027-01-15
updated: 2026-12-28
tag: Research
---

We put a cookie banner on a test page, clicked Reject, and read every request Google Analytics made afterwards. It kept working. One request left when a page opened and another when we left it, the second with the time we had spent there in thousandths of a second. No cookie was stored, and every page load got a new visitor number.

That is the set-up Google calls advanced. In the other one, called basic, the tag waits for your answer, and after Reject we counted no requests at all. The banner looks the same in both.

We make Privytics, an analytics tool that competes with Google's and also sends a request per page, without cookies. So check our work: the page, the script and every request are [public](https://github.com/sergiarguimbau/privytics/tree/privytics/apps/public/research/google-analytics-after-reject).

## What we did

On 28 December 2026 we built a two-page shop that does not exist, with a banner, Google's real tag and a made-up account number. Chrome 159 went through the same visit three times for each set-up: open a page, click the button, send one test event, go to a second page, reload it, leave. We read each request and stopped it on our own Mac, so the only thing that went to Google was the download of its script. The three rounds gave the same result.

![Requests during a two-page visit. Advanced set-up after Reject: four, with a new visitor number on page two and no cookie. After Accept: five, all with one number kept in a cookie. Basic set-up after Reject: none.](/images/blog/google-analytics-after-reject.svg)

The picture leaves out the test event and the reload.

The first request in the advanced set-up left before we had touched the banner. The tag loads first and hears your answer later. Clicking Reject sent nothing by itself. It changed a code, `gcd`, in the requests that followed, from "no answer yet" to "refused".

Real sites do this too. When we [opened popular European websites](/blog/european-websites-before-consent) and clicked nothing, Google's tag sent a request marked as refused on 37 of the 224 we could count, before any answer.

## The two requests side by side

Both come from the second page, after the click.

| In plain words | Field | After Reject | After Accept |
| --- | --- | --- | --- |
| What happened | `en` | page_view | the same |
| Address of the page | `dl` | `https://shop.example/contact` | the same |
| Title of the page | `dt` | Contact \| Example Shop | the same |
| Page before this one, full address | `dr` | `https://shop.example/pricing?utm_source=newsletter` | the same |
| Language | `ul` | en-gb | the same |
| Screen size | `sr` | 1440x900 | the same |
| System and exact version | `uap`, `uapv` | macOS, 15.7.7 | the same |
| Processor | `uaa`, `uab` | arm, 64 | the same |
| Browser and exact version | `uafvl` | Chrome 159.0.8154.113 | the same |
| Phone or not, and which model | `uamb`, `uam` | 0, empty | the same |
| The site's account number | `tid` | G-0000000000 | the same |
| Visitor number | `cid` | 215401969.1798448537, new on every page load | 143312725.1798448551, the one in the cookie |
| Visit number | `sid` | new on every page load | kept from page to page |
| Visits so far | `sct` | 1 | 1 |
| First time here, new visit | `_fv`, `_ss`, `_nsi` | yes on every page | absent |
| Engaged visit | `seg` | 0 | 1 |
| Cookies allowed: ads, analytics | `gcs` | G100 (no, no) | G111 (yes, yes) |
| Each consent, and how it was given | `gcd` | 13q3q3q2q5l1 | 13r3r3r2r5l1 |
| Personalised ads switched off | `npa` | 1 | 0 |

The request sent on leaving a page repeats most of this and adds `_et`, the time spent since the request before it. We had waited six seconds. It said 6,040 milliseconds.

After Reject the request is slightly longer, 37 fields against 35. With no cookie to read, the tag treats every page as somebody's first visit and says so. We left out 14 fields that hold versions, counters and internal flags. Google explains few of these names in public, so most of the plain words are our reading of values we had set ourselves.

Your IP address and browser name travel with any web request, this one included. Google [says](https://support.google.com/analytics/answer/9976101) that Analytics does not store or log IP addresses. The same page describes these requests, which it calls cookieless pings, and names the browser, the screen size and the full page address. It does not mention the page title or the time spent.

## How long the visitor number lasts

After Reject, the number lived as long as the page stayed loaded. A second page got a new one, and so did a reload. The address of the previous page, which each request carries, still ties the two together. We cannot see whether anybody uses it that way.

In two cases the number goes further.

**Sites that change page without reloading.** Many web apps swap the content and never load a new page. We changed page three times that way after Reject, and all five requests of the visit carried the same number.

**People who accept.** The number in the request sent before the click was the one then saved in the cookie. For someone who accepts, what happened before the answer is joined to everything after it.

## How to check any website

1. Open the site in a private window, with any ad blocker off, and leave the banner alone.
2. Press F12 (Cmd+Option+I on a Mac), open the Network tab, tick "Preserve log" and type `gcs=` in the filter box. Reload the page.
3. Click Reject, then open another page of the site.
4. Click one of the new rows and look for `gcs` under Payload.

| What you see after Reject | What it means |
| --- | --- |
| No rows | The tag waits for a yes, or the site does not use Google's tags |
| `G100` | Refused, and the advanced set-up is running |
| `G101` | Analytics cookies allowed, ad cookies refused |
| `G111` | Google is being told that you accepted |

Google [says what `gcs` is for](https://developers.google.com/tag-platform/security/concepts/consent-mode) but not how to read it. The meanings come from [Simo Ahava's list](https://www.simoahava.com/analytics/consent-mode-v2-google-tags/), and they matched our test.

The last row is rare but real. In [a study by OpenDingo](https://opendingo.com/research/2026-11-popular-websites) from November and December 2026, a click on "Reject all" worked on 9,260 sites, and 206 of them, 2.2%, still told Google that the visitor had agreed. The same study found Google Analytics after the click on 15% of the sites. That figure leaves out tags marked "consent denied", the kind described here.

If the site is yours, the choice between advanced and basic is made in your consent tool or tag manager: basic means that Google's tags are blocked until somebody accepts. What you lose in reports is covered in [our post on Consent Mode](/blog/google-consent-mode-v2-alternative).

## What this test does not show

- We read what the browser sends. What Google keeps, or does with it, is not visible from outside.
- A made-up account number has no settings behind it. A real one can change the request, for example by [removing email addresses](https://support.google.com/analytics/answer/13544947) from page addresses.
- We tested Google Analytics alone, without Google Ads tags, in one browser without a visible window, with the tag Google served on 28 December 2026.

## FAQ

### Does Reject stop the Google Analytics cookie?

In our test, yes. No Reject visit stored a cookie, in either set-up.

### Can the site owner see my visit after I click Reject?

Not in the ordinary reports, where Google uses these requests [to estimate](https://support.google.com/analytics/answer/11161109) what refusing visitors did, if the site has enough traffic. The raw export is different. Google [says](https://support.google.com/analytics/answer/9358801) that the requests appear in it, so an owner who exports to BigQuery has them as rows.
