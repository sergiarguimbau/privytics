# What five ad and analytics tags try to send from an invented clinic page

Data for https://privytics.com/blog/fake-clinic-ad-trackers, measured on 28 December 2026 with Chrome 159.0.8154.113 (headless) on macOS, from a connection in the EU.

- `clinic.cjs`: the page, the invented patient, the five tags (Meta Pixel, Google Analytics, LinkedIn Insight Tag, TikTok Pixel, Microsoft UET) with made-up account numbers, and the visit. Each tag is visited three times with a form that uses `post` and three times with one that uses `get`. `node clinic.cjs 3 > results.json`
- `catcher.cjs`: Chrome is told that every host on the internet is this small local server. It serves the page, downloads the companies' script files for the browser, and writes down every other request, answering it with an empty 204. Nothing about the visit leaves the computer: the script downloads carry the made-up account number and the name `clinic.example`.
- `results.json`: every request, the planted items found in it and the text around each one. The first round also has the address and the decoded body, cut at 2,500 and 3,500 characters.

Needs Node 20 or later, `npm i @playwright/test`, Google Chrome and `openssl`.

The three rounds agree for every tag and both forms: the same planted items and the same number of requests.

## How a planted item is found

Each request is searched as it is and after undoing URL encoding, base64 and gzip (LinkedIn packs its requests that way). The typed email and phone number are also searched as SHA-256 hashes. Other ways of hiding a value would be missed.

## Limits

- Made-up account numbers load no settings. Meta answered ours with a settings file whose only entry for that number is an "empty plugin", so its automatic collection of button clicks did not run. The Google tag came without enhanced measurement (file downloads, form buttons) and without email redaction.
- "Not found" means not in this test. It does not mean that a company never collects it.
- Every request got an empty answer, so anything a tag does after a real reply is missing.
- We planted the email and the token in the page address ourselves.
