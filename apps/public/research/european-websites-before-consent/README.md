# 250 popular European websites, opened and left alone

Data for https://privytics.com/blog/european-websites-before-consent, measured on 28 December 2026.

- `sites.csv`: the selection (country, Tranco rank, domain): the first 50 domains of each country ending (.es, .fr, .de, .it, .nl) in the Tranco ranks of 27 December 2026, after removing adult sites, infrastructure domains (mail, DNS, hosting, ad serving) and second addresses of a brand already in the list. Link shorteners and foreign services that only borrow the ending went too. A brand with an address in several countries stays only in the first one, in the order Spain, France, Germany, Italy, Netherlands. The removal was done by hand, so it is a judgement.
- `crawl.cjs`: opens each site once and records what the browser did. It clicks nothing.
- `analyse.py`: turns two visits into totals per country. The lists of cookies and companies are at the top. `python3 analyse.py sites.csv visit1 visit2 > results.csv`
- `results.csv`: the totals. We publish no result for a single website.

## How it was run

- From Spain, in visible Chrome driven by Playwright, one empty profile per site, the language of the country, 8 seconds after the page had loaded. First visit from 09:27, second from 09:46 (Central European Time).
- The first version of the script mishandled addresses that only work with `www.`. 25 addresses that had not opened properly were therefore opened twice more with the version published here. Addresses that refused the browser (HTTP 403 or a "confirm you are human" page) were not tried again.
- A site counts when it opened in both visits, and a cookie, company or consent code counts when both visits show it.
- 26 addresses are not counted: 11 refused the browser at least once, 5 did not load within 75 seconds, 4 did not answer (no DNS record or connection refused), 5 led to the same place as another address and 1 sent visitors from Spain to its Spanish site.
- We looked at a screenshot of every site that counts. A third visit to the 53 sites with a tracking cookie found one on 52 again; the other site refused the visit.

## Definitions

- **Tracking cookie**: a persistent cookie (one day or more) that holds an identifier and that its owner documents as analytics or advertising. Sources: [Google](https://business.safety.google/adscookies/), [Adobe](https://experienceleague.adobe.com/en/docs/core-services/interface/administration/ec-cookies/cookies-am), [Mapp](https://docs.mapp.com/docs/which-cookies-are-set-by-mapp-intelligence), [Microsoft Clarity](https://learn.microsoft.com/en-us/clarity/setup-and-installation/cookie-list), [Chartbeat](https://help.chartbeat.com/hc/en-us/articles/360044659014-Chartbeat-Cookies), [Amplitude](https://amplitude.com/docs/sdks/analytics/browser/cookies-and-consent-management), [Meta](https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/fbp-and-fbc). `demdex` is counted as advertising because Adobe documents it under Audience Manager; Adobe's shared visitor ID service can set it too. Without the sites that had only that cookie, Italy would be 20 of 43 and Spain 12 of 47.
- **Measurement cookie**: from a tool on [the list the French regulator published until at least November 2025](https://web.archive.org/web/20241223204245/https://www.cnil.fr/fr/cookies-et-autres-traceurs/regles/cookies-solutions-pour-les-outils-de-mesure-daudience). Being on that list does not mean that a site has set the tool up for the exemption.
- **Company contacted**: the browser asked one of the domains in `COMPANIES` for something. The list was made by hand from the domains seen in the crawl, with [EasyList and EasyPrivacy](https://easylist.to/) as a guide.
- **`ga_hit`**: a request to a path with `/g/collect`, either to Google (`ga_hit_to_google`, 55 of 70 sites) or to a relay run for the site. The code in `gcs` is `G1`, then ads, then analytics: 1 granted, 0 denied.
- **`banner_proven`**: the site's consent tool answered through the IAB TCF interface that its banner was on screen, with no purpose accepted.
