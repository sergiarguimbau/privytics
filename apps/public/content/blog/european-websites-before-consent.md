---
slug: european-websites-before-consent
title: "Half of Italy's top sites set tracking cookies before you click"
description: "We opened 250 popular European websites and clicked nothing. In Italy, 22 of 43 set a tracking cookie anyway. In France, 3 of 46."
date: 2027-01-08
updated: 2026-12-28
tag: Research
---

On 28 December 2026 we opened 250 popular websites from Spain, France, Germany, Italy and the Netherlands, and clicked nothing. In Italy, 22 of the 43 sites we could count stored a tracking cookie anyway. In Germany it was 3 of 45 and in France 3 of 46, but 27 more French sites set a measurement cookie that can be exempt from consent there.

We make Privytics, an analytics tool that sets no cookies, so we are not neutral here. The list of sites, the script and the totals are [public](https://github.com/sergiarguimbau/privytics/tree/privytics/apps/public/research/european-websites-before-consent), so you can run it again. We do not name the websites.

## What we counted

We took 50 sites per country from the [Tranco ranking](https://tranco-list.eu/), going by the ending of the address (.it, .fr and so on). Adult sites and infrastructure domains were removed first, and a brand present in several countries was kept only once. A script opened each home page from Spain, in a visible Chrome window with an empty profile, waited 8 seconds and closed it. We did that twice, and something counts only if it happened both times. 224 sites could be counted.

A tracking cookie, for this test, holds an ID for your browser, lasts at least a day and is documented by its owner as analytics or advertising. Google Analytics' `_ga` and Meta's `_fbp` are examples.

One group is counted apart. The French regulator used to publish [a list of audience measurement tools](https://web.archive.org/web/20241223204245/https://www.cnil.fr/fr/cookies-et-autres-traceurs/regles/cookies-solutions-pour-les-outils-de-mesure-daudience) that can be set up to run without consent, such as Piano, Matomo and Adobe Analytics. Their cookies are not in the headline numbers.

![Share of popular sites that set a tracking cookie before any click: Italy 51%, Netherlands 28%, Spain 28%, Germany 7%, France 7%.](/images/blog/european-websites-before-consent.svg)

| Before any click | Italy | Spain | Netherlands | Germany | France | All |
| --- | --- | --- | --- | --- | --- | --- |
| Sites counted | 43 | 47 | 43 | 45 | 46 | 224 |
| Set a tracking cookie | 22 | 13 | 12 | 3 | 3 | 53 |
| of those, an advertising one | 9 | 8 | 1 | 2 | 1 | 21 |
| Set only a cookie from the French list | 4 | 0 | 6 | 8 | 27 | 45 |
| Contacted an ad or analytics company | 34 | 34 | 23 | 10 | 16 | 117 |

Spain and the Netherlands are level, and a gap of one or two sites means nothing. The gap between Italy and France is large, but it depends on leaving out the tools on the French list. Add those cookies and France has 30 sites of 46, Italy 26 of 43.

## The banner was there, waiting

We looked at a screenshot of every site. Of the 53 with a tracking cookie, 48 had a cookie notice on screen, still untouched. The other 5 showed no notice we could see. Three notices said that simply browsing on counts as a yes.

Many consent tools also report their own state to the page. On 95 sites the tool said that its banner was open and nothing had been accepted. 26 of those 95 had already set a tracking cookie.

We then visited the 53 sites a third time. The same kind of cookie was back on 52 of them, and the last site refused to open.

## Half contacted an ad or analytics company

On 117 of the 224 sites, the browser contacted at least one advertising or analytics company before any click. Google was one of them on 90 sites. The highest count on a single site was 23 companies.

A contact is less than a cookie, but the company still sees your IP address, your browser and usually which site you are on. We left out the tools on the French list, tag managers, consent tools, fonts, security and performance monitoring, so this is a low count.

Germany was the quietest: 35 of its 45 sites set no tracking cookie and contacted none of these companies.

A much larger study points the same way. [OpenDingo](https://opendingo.com/research/2026-11-popular-websites) checked 40,215 sites in November and December 2026. Among those with an EU or EEA country ending, 38.4% loaded a well-known tracker before the visitor had chosen. Its list and its sample differ from ours, so do not compare the percentages directly.

## What Google Analytics was told

On 70 sites the browser sent a Google Analytics hit, a small report of the visit, before any click: on 55 straight to Google, on 15 to an address of the site itself, which can pass it on. Each hit can carry a code, [`gcs`](https://developers.google.com/tag-platform/security/concepts/consent-mode), that says what the visitor has allowed.

| What the hit said | Sites | Set a Google Analytics cookie |
| --- | --- | --- |
| Ads and analytics denied | 37 | 0 |
| Analytics granted | 12 | 12 |
| No clear answer, usually no code at all | 21 | 21 |

The code belongs to Consent Mode, Google's way for a site to pass on your choice. It did what it promises about cookies: the 37 sites that said "denied" set none from Google Analytics. The visit [was still reported](/blog/google-analytics-after-reject), because Google's tag sends [a ping without cookies](/blog/google-consent-mode-v2-alternative) in that case.

## Why Italy and France look so different

We only see these sites from outside, so take these as clues.

- **France has another route.** 29 of the 46 French sites set a cookie from a tool on the regulator's old list, and only 3 sent a Google Analytics hit. So most French sites do start measuring before you click. They use tools that can qualify for the exemption, if the site has set them up for it, which we cannot check.
- **Italy allows some analytics too.** Its regulator accepts third-party analytics without consent on conditions, such as masking part of the IP address and not combining the data with anything else ([guidelines of June 2021, section 7.2](https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/9677876)). Some of the 12 Italian sites with a Google Analytics cookie may rely on that. That would not explain the 9 with an advertising cookie.
- **The Netherlands is relaxed about analytics.** The Dutch government says that analytics cookies [barely affect privacy](https://www.rijksoverheid.nl/themas/overheid-en-democratie/privacy-en-persoonsgegevens/vraag-en-antwoord/internet-radio-en-telefonie/mag-een-website-ongevraagd-cookies-plaatsen) and need no consent. 8 of the 12 "analytics granted" sites are Dutch.

That is why these numbers describe what happened in a browser, and do not tell you whether a site broke a rule. The rules may change too, with [an EU cookie reform](/blog/eu-cookie-banner-reform) under negotiation.

## Check your own site in two minutes

1. Open your home page in a private window and leave the banner alone.
2. Press F12 (Cmd+Option+I on a Mac). In Chrome, open **Application**, then **Cookies**, and look at every domain listed there.
3. Open **Network**, type `collect` in the filter and reload. In a Google Analytics hit, `gcs=G100` means both denied, `G101` means analytics granted, `G111` means both granted.

| Cookie you may find | Who it belongs to |
| --- | --- |
| `_ga`, `_ga_...`, `FPID` | Google Analytics |
| `_gcl_au`, `IDE` | Google's advertising products |
| `_fbp` | Meta |
| `demdex` | Adobe Audience Manager |
| `_clck` | Microsoft Clarity |
| `_hjSessionUser_...` | Hotjar |

If one of them is there before you choose, check the order first: the consent tool, with its default set to denied, has to run before any other tag. If all you need is visitor counts, analytics without cookies [usually needs no banner](/blog/cookieless-analytics-gdpr-cookie-banner).

## What this test cannot show

- It is one place, one browser driven by a script, one day and only home pages. A site may behave differently for visitors from its own country.
- 26 of the 250 addresses are not in the count. 11 refused our browser at least once, 5 did not load in time, 4 did not answer at all, and 6 led to a page we had already counted or to another country's version.
- Two of the 22 Italian sites set only `demdex`, which Adobe also uses for a visitor ID shared by its tools. Without them, Italy is at 20 of 43.
- We match names against a list. A tracker that is not on it, or that starts after 8 seconds, is missing from these figures.
- The lists are full of newspapers, universities and public bodies, and leave out popular sites that end in .com. Small business sites may look different.
