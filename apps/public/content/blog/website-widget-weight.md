---
slug: website-widget-weight
title: "We weighed 15 popular website widgets. One added 4.5 MB"
description: "One Calendly booking form added 4.5 MB to an empty page and a YouTube video 1.3 MB. The full table, and how to load them only when needed."
date: 2027-01-22
updated: 2026-12-28
tag: Research
---

We took a page with nothing on it and added one Calendly booking form. It downloaded 4.5 MB from ten servers before anyone had picked a date. The median home page weighed [2.9 MB on desktop](https://almanac.httparchive.org/en/2025/page-weight) in July 2025, pictures and all.

A YouTube video added 1.3 MB without being played. A Google map added 0.8 MB. We weighed 15 widgets this way on 28 December 2026 (YouTube twice), then a group of analytics tags. We make one of those, Privytics, and it is in the table with the others.

## The table

Every number is for a first visit with an empty cache: one widget on an empty page, nothing clicked, 15 seconds of waiting. We did it three times and took the median. A server here is one host name.

![What one widget adds to an empty page on a first visit: Calendly 4,502 KB, SoundCloud 1,490 KB, YouTube 1,298 KB, Facebook 1,084 KB, Instagram 1,076 KB, Google Maps 763 KB, Vimeo 447 KB, Google Fonts 50 KB.](/images/blog/website-widget-weight.svg)

| Widget | Downloaded | Requests | Servers | Cookies before any click |
| --- | --- | --- | --- | --- |
| Calendly booking form | 4,502 KB | 36 | 10 | 4 |
| SoundCloud track | 1,490 KB | 99 | 6 | 0 |
| YouTube video | 1,298 KB | 18 | 9 | 5 |
| YouTube video, no-cookie address | 1,295 KB | 15 | 7 | 0 |
| Facebook page box | 1,084 KB | 26 | 3 | 0 |
| Instagram post ¹ | 1,076 KB | 37 | 3 | 0 |
| Google reCAPTCHA, checkbox | 844 KB | 13 | 3 | 1 |
| Spotify track | 831 KB | 34 | 7 | 2 |
| Google Maps | 763 KB | 37 | 6 | 0 |
| hCaptcha | 586 KB | 5 | 4 | 1 |
| OpenStreetMap | 550 KB | 9 | 2 | 0 |
| X post | 452 KB | 20 | 5 | 2 |
| Vimeo video | 447 KB | 21 | 7 | 4 |
| Cloudflare Turnstile | 336 KB | 3 | 1 | 0 |
| Stripe.js | 308 KB | 6 | 3 | 3 |
| Google Fonts, one family | 50 KB | 2 | 2 | 0 |

¹ Instagram's page also starts two image downloads and cancels them. With those, up to 0.3 MB more came down the line.

Some of these cookies are there to stop bots or fraud, so the last column is a count, not a verdict.

## Where Calendly's 4.5 MB goes

One script file is 1.8 MB and one style sheet is 1.4 MB, both already compressed. The form also brings Google's reCAPTCHA script, 368 KB, and downloads it twice. It even brings its own cookie banner, which opens inside your page unless you [choose to hide it](https://calendly.com/help/calendly-cookie-management-and-banner).

Almost all of it arrives even when there is no calendar to show. Our first attempt used an address with no event behind it, and the form only said that the link was not valid. It weighed 4.5 MB too.

## YouTube's no-cookie player weighs the same

The address `youtube-nocookie.com` kept its promise in our test: no cookies, against five from the normal player. It saved 3 KB out of 1,298.

It did leave two entries in the browser's local storage, before anybody pressed play. The European rule behind cookie banners covers that kind of storage too, as we explain in [do you need a cookie banner](/blog/cookieless-analytics-gdpr-cookie-banner).

## Analytics tags, weighed the same way

| Tag | Downloaded | Requests | Servers | Cookies before any click |
| --- | --- | --- | --- | --- |
| Google Analytics ² | 161 KB | 2 | 2 | 2 |
| Meta pixel ² | 108 KB | 3 | 2 | 0 |
| Matomo ³ | 71 KB | 3 | 2 | 2 |
| Umami | 6 KB | 2 | 2 | 0 |
| Privytics | 5 KB | 2 | 2 | 0 |
| Plausible ⁴ | 2 KB | 1 | 1 | 0 |

² With made-up IDs, so these are minimums. The Google script for 25 real IDs was 168 to 204 KB. The settings file of 8 real Meta pixels was 63 to 162 KB instead of 3 KB, and seven of the eight pixels weighed more than 200 KB in total. A real pixel normally [sets a cookie as well](https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/fbp-and-fbc), `_fbp`.

³ Matomo Cloud's public demo. The script of a new self-hosted Matomo 6.0.1 is 22 KB.

⁴ The older script for any domain. The one on Plausible's own home page is 3 KB. Plausible ignores automated browsers, so its row lacks one small request.

Plausible is the lightest and we come second. Between 2 KB and 6 KB no visitor will notice a difference. If your page also has a booking form or a video, the analytics tag is not what makes it heavy.

## Load it when somebody asks for it

Visitors who never book, play or zoom download everything too. There are three ways to stop that, and this is what each one saved:

| Widget and method | Normal | Before a click or scroll |
| --- | --- | --- |
| Calendly, its own pop-up link | 4,502 KB | 7 KB |
| Calendly, our link below | 4,502 KB | 0 KB |
| YouTube, our link below | 1,298 KB | 0 KB |
| Instagram, our link below | 1,076 KB | 0 KB |
| YouTube far down the page, `loading="lazy"` | 1,293 KB | 0 KB |

**Use Calendly's pop-up.** Among its embed options is one called [pop-up text](https://calendly.com/help/embed-options-overview): a link that opens the same form over your page. Calendly gives you the code to paste.

**Add one attribute.** For a video or map further down the page, write `loading="lazy"` in the `<iframe>` tag. The browser then waits until the visitor scrolls near it. It does nothing for a widget at the top.

**Put a link in its place.** This works for anything that has an embed address. The link becomes the player when it is clicked, and it still works as a normal link without JavaScript:

```html
<a href="https://www.youtube.com/watch?v=VIDEO_ID"
   data-embed="https://www.youtube-nocookie.com/embed/VIDEO_ID?autoplay=1">
  Play the video
</a>

<script>
  for (const link of document.querySelectorAll('a[data-embed]')) {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      const frame = document.createElement('iframe');
      frame.src = link.dataset.embed;
      frame.title = link.textContent.trim();
      frame.width = '100%';
      frame.height = 400;
      frame.allow = 'autoplay; fullscreen';
      link.replaceWith(frame);
    });
  }
</script>
```

For a booking form, change the height from 400 to 700. You can add a picture of the video to the link, and it costs what the picture weighs: YouTube's own thumbnail for our test video is 16 KB. Keep the words as well, because screen readers use them as the name of the player.

People who click still download the whole widget. The Instagram post was heavier this way, about 2 MB instead of 1.1, because it loaded larger pictures in the wider frame.

## A paragraph for your client

> The booking form adds 4.5 MB to a visitor's first page, including for the people who never book. That is more than the median home page weighs in total. On a 10 Mbit/s connection it takes at least 3.6 seconds to download. If we open the form from a button, only the people who click it download it.

If the client says that browsers keep these files, that is right. We opened a second page with the same widget, and Calendly and YouTube each needed less than 100 KB more. The weight falls on the first visit, the one where people decide whether to stay.

## What this test cannot tell you

Weight is not the same as slowness. Many widgets load after your own content, so they cost data and battery before they cost you a visible delay.

We used one public example of each widget, in Chrome 159 running without a visible window, from Spain. Another map, post or country will give other numbers. The three robot checks ran with their makers' test keys, and nobody solved them. Chat boxes, Hotjar and Microsoft Clarity are missing because they need an account.

To weigh your own page, open it in a private window, open Chrome's developer tools, choose Network, tick "Disable cache" and reload. The total is at the bottom. The [script and every result](https://github.com/sergiarguimbau/privytics/tree/privytics/apps/public/research/website-widget-weight) are public if you want to repeat ours. For the cookie side of the same question, see [what European websites store before you click](/blog/european-websites-before-consent).
