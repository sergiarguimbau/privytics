---
slug: fake-clinic-ad-trackers
title: "We built a fake clinic website to see what tracking tags send"
description: "Five common tags, one invented patient. Two tried to send the name of the lab result we clicked, and all five the full page address."
date: 2027-02-23
updated: 2026-12-28
tag: Research
---

We built a website for a clinic that does not exist, with a patient who does not exist, and put five common tags on it one at a time: Meta, Google, LinkedIn, TikTok and Microsoft. Then we clicked on a file called `lab-result-hepatitis-marisol.pdf`. The LinkedIn and TikTok tags tried to send that file name to their companies. All five tried to send the full address of the page, which held an email address and a secret token (a code that can open a page without a password).

We planted the email and the token in the address ourselves. A careful site keeps them out. Look at your own password reset and booking links before you decide that yours is one.

We make Privytics, an analytics tool, so some of these companies are competitors. The page, the script and what each tag tried to send are [public](https://github.com/sergiarguimbau/privytics/tree/privytics/apps/public/research/fake-clinic-ad-trackers).

## What we did

Each tag was the company's standard snippet with a made-up account number. For Google we used the Analytics tag. On 28 December 2026 every tag got the same visit in Chrome 159: open the results page, click the file, fill in a form with a name, an email, a phone number and symptoms, then press "Book hepatitis C treatment". We ran it three times per tag.

A script read every request and stopped it on our own Mac. The companies received nothing about the visit. The only thing that went out was the download of their scripts, with our made-up account number and site name.

![Parts of the fake clinic page and the tags that tried to send them. Page address: all five. Page title: Google, LinkedIn, TikTok and Microsoft. Clicked file and clicked button: LinkedIn and TikTok. Typed answers: none.](/images/blog/fake-clinic-ad-trackers.svg)

## What each tag tried to send

| Tag | Email and token in the page address | Page title | Name of the clicked file | Text of the clicked button | Typed answers |
| --- | --- | --- | --- | --- | --- |
| Meta | Yes | No | No ¹ | No ¹ | No |
| Google | Yes ² | Yes | No ¹ | No ¹ | No |
| LinkedIn | Yes | Yes | Yes | Yes | No |
| TikTok | Yes | Yes | Yes | Yes | No |
| Microsoft | Yes | Yes | No | No | No |

¹ Our test could not show this, see the next section. ² A real account may remove the email.

All three rounds gave the same table. The page title was "Hepatitis results for Marisol", so four of the five tried to send a first name and an illness before anybody clicked anything.

The page after the form had a clean address, `/thanks`. It did not help much. Meta, Google, TikTok and Microsoft also report the page you came from, so the email and the token went into the requests a second time.

## What a made-up account hides

Some of what these tags do is decided by settings in the site's account. Ours were invented, so read "No" as "not in this test" and never as "this company does not do it".

**Meta** answered our number with a settings file that switched nothing on. With a real one, its documentation says, "The Meta Pixel will send [button click and page metadata](https://developers.facebook.com/docs/meta-pixel/advanced/)" unless the site turns that off. In 2022 [The Markup](https://themarkup.org/pixel-hunt/2022/06/16/facebook-is-receiving-sensitive-medical-information-from-hospital-websites) found the pixel on the booking pages of 33 of America's top 100 hospitals, sending things such as the text of the button and the doctor's name. On one site it also sent the name, email and phone number typed into the booking form, scrambled in a way that Meta can match to its users.

**Google** has an option called [enhanced measurement](https://support.google.com/analytics/answer/9216061), which it [recommends](https://support.google.com/analytics/answer/9304153) when you set up a site. It reports the name and link text of a clicked PDF, and the text of a form's button. In the other direction, a new Analytics property [removes email addresses](https://support.google.com/analytics/answer/13544947) from page addresses by default. A token stays unless you add its name to a list.

**LinkedIn** and **TikTok** tried to send the clicks without any setting from us. Both document this: LinkedIn's [help page](https://www.linkedin.com/help/linkedin/answer/a7155497) names button clicks and their text, and TikTok's [lists](https://ads.tiktok.com/help/article/tiktok-pixel) button clicks and page metadata among the things its pixel collects. **Microsoft** sent back a short file of switches, nearly all off for our number. A real account may differ.

## The form was safe until we changed one word

None of the five tried to send what we typed, while the form worked in the normal way. TikTok's did try to report that somebody had started to fill it in. We also looked for the scrambled form of the email and the phone number (a SHA-256 hash), which ad companies use to match people, and did not find it.

Then we changed `method="post"` to `method="get"` in the page and ran three more rounds. The browser now writes the answers into the address of the next page:

`/thanks?full_name=Marisol+Typedname&email=…&phone=612345678&symptoms=Night+sweats`

All five tags tried to send that address, with the name, the email, the phone number and the symptoms in it. No tag had to read the form. The site had published the answers in its own address, and every tag sends the address.

## Who is meant to prevent this

The website, according to LinkedIn and Google. LinkedIn [tells advertisers](https://www.linkedin.com/help/linkedin/answer/a7155497) not to install its tag on pages with sensitive data, such as medical appointments. Google [says](https://support.google.com/analytics/answer/6366371) that addresses and titles must be free of personal information.

It can go wrong by accident. In 2021 a storage company [explained](https://www.backblaze.com/blog/privacy-update-third-party-tracking/) how a Facebook tag meant for its marketing pages had been set to run on every page. On the one that listed customers' files, it picked up names and sizes when somebody opened a file's details.

## How to check your own site

1. In a private window, open the most private page you have: an account, an order, a booking, a password reset. Accept the cookies, because many tags wait for that ([not all](/blog/european-websites-before-consent)).
2. Press F12 (Cmd+Option+I on a Mac), open the Network tab, tick "Preserve log" and reload the page.
3. Type each of these in the filter box: `facebook.com/tr`, `g/collect`, `px.ads.linkedin`, `analytics.tiktok`, `bat.bing`. Any row means that the tag runs on this page.
4. Read the address bar, here and on the page after your form. If you see an email, a name or a token, expect it in those rows.
5. Click a file and a button. If a new row appears at that moment, open it and read Payload. LinkedIn's is compressed, so there the row itself is your answer.

If you find something, take the tags off every page behind a login and every page about health or money. Then clean the addresses. Meta's click collection and Google's enhanced measurement can each be switched off.

## What this test does not show

- We saw what each tag tries to send, not what a company keeps. Meta told The Markup that it removes potentially sensitive health data when its filters detect it.
- Every request got an empty answer, so anything a tag does after a real reply is missing.
- It was one page, one browser without a visible window and the scripts served on 28 December 2026.

## FAQ

### Does a cookie banner solve this?

Only for people who refuse, and only if the tags wait for the answer. After Accept, the tags do what you see above. Google's tag has [a set-up that keeps sending after Reject](/blog/google-analytics-after-reject).

### Would Privytics have received the token?

Yes. Our script records the page address and the page title too, so a secret in the address would reach us. The standard snippet does not collect the text of buttons, but it does record clicks on links to other websites, with their address and text. The place to fix that is the site: keep secrets out of the address.
