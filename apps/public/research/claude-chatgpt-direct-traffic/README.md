# Why visits from Claude, Slack and apps arrive without a source

Files behind https://privytics.com/blog/claude-chatgpt-direct-traffic. Everything was run on 28 December 2026.

| File | What it is |
| --- | --- |
| `referrer-test.mjs` | Two local HTTPS sites, 15 kinds of link, one real click each in Chrome and WebKit |
| `referrer-results.tsv` | Its output. Three runs, all identical. Chrome 159, WebKit 26.5 |
| `app-results.jsonl` | Links handed to a browser by the system, as an app does, with nothing open before |
| `policies.tsv` | What 15 services send to a visitor who is not signed in |
| `ai-visits.cjs` | 14 assistants, once with the referrer only and once with `utm_source` only, sent to four analytics tools |
| `labels.sh` | Reads how each tool stored those visits |
| `tool-labels.tsv` | The result. Four runs, all labels identical |

## Links

    npm i playwright
    npx playwright install webkit
    node referrer-test.mjs

Links from apps, on a Mac with Xcode:

    node referrer-test.mjs listen 8090
    open -a "Google Chrome" "http://localhost:8090/from-mac-app"
    xcrun simctl openurl booted "http://localhost:8090/from-iphone-app"

We used Chrome for Testing 153 on macOS and Safari in a simulated iPhone 16 Pro with iOS 18.4. Android, Firefox and browsers built into apps were not tested.

## Policies

    curl -sL -D - -o page.html -A "<a normal Chrome user agent>" https://www.perplexity.ai/ | grep -i '^referrer-policy'
    grep -io '<meta[^>]*name="referrer"[^>]*>' page.html

A policy is the default for the page. A single link can change it with `rel="noreferrer"` or a `referrerpolicy` of its own, and we could not see the links inside answers without an account.

## Tools

Umami 3.5.1, Plausible Community Edition 3.2.2, Matomo 6.0.1 and Privytics (commit bee34c1f), all with default settings, in the test bench of `../same-visits-five-analytics-tools`. Each visit had its own IP address.

- The tag for ChatGPT is the one OpenAI documents. The other tags are short names we chose.
- Umami's channel is computed when the report is drawn, so `labels.sh` repeats the rule from its source code.
- Matomo compares the tag with its list of assistant addresses (`plugins/Referrers/Columns/Base.php`, 6.0.1). It refreshes that list weekly. Ours was the one that came with the installation, from before Kimi was added on 31 October 2026.
- `googsrc=ai-uk` stayed in the address that Matomo stored, in Umami's `url_query` and in Privytics' `__query.googsrc`. Plausible CE keeps the path only.
- Umami stored 128 of the 132 visits; the other tools stored all of them. The four missing ones were in runs 1 and 2. We suspect the proxy of those runs, which kept connections open, and not Umami: run 4 used the simpler proxy in `../same-visits-five-analytics-tools` and lost none.
- `copilot-new` and `notebook-new` use the addresses that copilot.microsoft.com and notebooklm.google.com sent us to on that day.
