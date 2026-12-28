---
slug: eu-cookie-banner-reform
title: "When can you delete your cookie banner? What the EU texts say"
description: "The reform is not law yet, as of 28 December 2026. What two EU drafts say about analytics, refusals and dates, with article numbers."
date: 2027-01-12
updated: 2026-12-28
tag: Compliance
---

The EU reform does not let you delete it yet. As of 28 December 2026 the cookie rule is still the one from 2009. Two EU drafts would let a website count its visitors without asking, and neither would remove the banner from a site with personalised ads. If analytics is the only reason you have a banner, you may not need to wait for the reform.

We make Privytics, a web analytics tool that sets no cookies, so we have a stake in how this ends. We read everything the two drafts say about data stored on a visitor's device, though not the whole documents. This is not legal advice. The article numbers are here so that a lawyer can check us.

## Where the reform stands

The reform is part of a larger bill called the Digital Omnibus. As of 28 December 2026:

- **The Commission** proposed it on 19 November 2025, as [COM(2025) 837](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:52025PC0837).
- **The Council**, which represents the national governments, agreed its version on 21 October 2026, in [document 14756/26](https://data.consilium.europa.eu/doc/document/ST-14756-2026-INIT/en/pdf).
- **The Parliament** has not agreed its version. Its [procedure file, 2025/0360(COD)](https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=2025/0360(COD)) says "Awaiting committee decision". It lists a committee draft report of 22 June 2026 and amendments to it, which we have not read.

Parliament and Council have to agree on one text before anything becomes law, so everything below can still change.

## The two drafts side by side

| | Today | Commission draft | Council draft |
| --- | --- | --- | --- |
| Count visitors without consent | No EU-wide exception; some countries allow it ¹ | Yes, if aggregated: Art. 88a(3)(c) | Yes, if anonymous and aggregated: Art. 5(3)(c) |
| Who may do the counting | Depends on the country | The site, for its own use; a supplier may act for it (recital 44) | The site, or a third party on its behalf: Art. 5(3)(c) |
| Refuse in one click | Not in the directive; most regulators expect a refuse option ² | Required: Art. 88a(4)(a) | Required: Art. 5(3) |
| How long a refusal lasts | No EU figure; France suggests 6 months ³ | At least 6 months: Art. 88a(4)(c) | At least 4 months: Art. 5(3) |
| Browser signals (your yes or no, sent by the browser itself) | No rule in Art. 5(3) | Sites must obey them, media services exempt: Art. 88b | Deleted |
| When it would apply | In force | 6 months after entry into force: Art. 88a(5) | 24 months after adoption: Art. 17(3) |

"Today" is Article 5(3) of the [ePrivacy Directive](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:02002L0058-20091219). Articles 88a and 88b would be new in the GDPR. The Council's articles are changes to the ePrivacy Directive.

¹ For example [France](https://www.cnil.fr/fr/cookies-solutions-pour-les-outils-de-mesure-daudience) and [Spain](https://www.aepd.es/guias/guia-cookies-analiticas-externas.pdf), under conditions. ² [Report of the EU regulators' cookie banner taskforce](https://www.edpb.europa.eu/system/files/2023-01/edpb_20230118_report_cookie_banner_taskforce_en.pdf), January 2023, paragraph 8. ³ [CNIL questions and answers](https://www.cnil.fr/fr/cookies-et-autres-traceurs/regles/cookies/FAQ), as good practice.

## Why the dates are so far apart

The Commission would move the cookie rule for personal data into the GDPR, which applies directly in every country. The Council crosses that out. It keeps the rule in the ePrivacy Directive, and a directive only works through national laws. So each government gets 24 months to write its own, and differences between countries could survive.

![Timeline in months after the law passes. Commission draft: visitor counting and refusal rules after 6 months, sites must obey browser signals after 24, big browsers must offer them after 48. Council draft: visitor counting and refusal rules after 24 months, browser signals deleted.](/images/blog/eu-cookie-banner-reform.svg)

With the Council's wording, the new rule could not apply before 2029: the law cannot pass before 2027, and the 24 months come on top. With the Commission's wording it would come about 18 months sooner. Neither is a forecast, because the dates are part of what is being negotiated.

## What "counting visitors" would cover

Both drafts are about totals, not people. The Council's recital 44d (recitals are the notes that explain a law) describes learning how a service is used "without analysing individual subscriber or user behaviour". Its Article 5(3)(c) sets these conditions:

- The only purpose is to measure the audience of that service.
- You do it yourself, or a supplier does it on your behalf.
- The data is not used for anything else, shared with third parties or combined with their data.

The Commission's version is shorter: the site measures "solely for its own use".

As we read it, a supplier that reuses your visitors' data for its own products would not fit the Council's conditions. Nor would following one person across several websites, or keeping a history for each named user. That last limit would apply to any tool that lets you identify signed-in users, ours included.

This is less new than it sounds. The French and Spanish regulators already accept audience measurement without consent on similar terms: for that site only, anonymous statistics, no cross-checking with other data. Spain even lists what you may measure, including page views, referrers, device types, time on page, bounce rate and clicks.

## What would still need a banner

Personalised ads and remarketing are on neither list of exceptions, so they would still need consent. The Council adds a narrow exception for measuring ads chosen only by the page or the search being viewed, without profiling: Article 5(3)(f). Embedded videos and chat widgets are not named. They would depend on what they store and why.

For those sites the change is in how the banner behaves. Refusing would take one click, and the site could not ask again for at least four or six months. The Council's recital 45 says when it could ask sooner: for example, if the purpose has changed or the visitor has deleted the cookie that remembered the answer.

## What a small site can do now

1. **See what your site stores.** Open it in a private window and leave the banner alone. In Chrome, press F12 (Cmd+Option+I on a Mac), open Application, and look at Cookies and Local storage.
2. **Remove what you don't use.** If nothing on the site stores or reads data on the device, you can [often drop the banner already](/blog/cookieless-analytics-gdpr-cookie-banner), depending on where your visitors are.
3. **If the banner stays, let people refuse in one click, as easily as they accept, and remember a refusal for six months.** On these two points that meets both drafts and the French advice.
4. **Ask your analytics supplier two questions in writing.** Do you use our visitors' data for your own purposes? Do you combine it with data from other sites? A yes to either takes you outside what France and Spain accept without consent, and would clash with the Council's draft.
5. **Don't spend money on browser signals yet.** One draft requires them and the other deletes them.

If your tool is Google Analytics, start with [whether it is legal in the EU](/blog/is-google-analytics-legal-eu-2026), which is a separate question from this reform.

## What would make this article out of date

A vote in Parliament, a deal between Parliament and Council, the published law, or new guidance from the regulator in your country. Check the [procedure file](https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=2025/0360(COD)) before you act on any of this. The PDF page of each clause, and a script that checks them, are in [our source notes](https://github.com/sergiarguimbau/privytics/tree/privytics/apps/public/research/eu-cookie-banner-reform).

## FAQ

### Is the EU abolishing cookie banners?

No. Both drafts keep consent as the general rule for storing or reading data on a visitor's device, and add exceptions to it.

### Is the reform only about cookies?

No. The Council's draft covers any information stored on or read from the device, which includes local storage. The Commission's covers personal data and leaves the current rule in place for the rest.

### Does it cover visitors from the UK?

No. The UK has its own law. Since 5 February 2026, [its cookie rules](https://www.legislation.gov.uk/ukpga/2025/18/schedule/12) allow statistics about how a site is used without consent, if you inform visitors, offer a free way to object and meet the other conditions.
