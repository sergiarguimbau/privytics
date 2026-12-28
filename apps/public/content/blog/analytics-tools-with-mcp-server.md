---
slug: analytics-tools-with-mcp-server
title: "Which analytics tools have an MCP server? 18 checked in December 2026"
description: "Plausible, Umami, PostHog, Mixpanel, GA4 and 13 more: who has an official MCP server, how you sign in, what it can change and whether the free plan has it."
date: 2026-12-28
updated: 2026-12-28
tag: Comparison
---

Most of them do. We opened the documentation of 18 web and product analytics tools on 28 December 2026, and 16 have an official MCP server. For Fathom and Pirsch we found only community projects.

An MCP server lets an assistant such as Claude, ChatGPT or Cursor read your analytics, so you can ask "[where did last week's sign-ups come from?](/blog/claude-chatgpt-direct-traffic)" instead of building a report. Having one no longer sets a tool apart. These four things do: who runs the server, how you sign in, whether it can change anything, and whether the free plan includes it.

We run Privytics, which is in the table with the same checks as the rest.

## The table

| Tool              | Official server  | Sign-in               | Can make changes      | On a free plan        |
|-------------------|------------------|-----------------------|-----------------------|-----------------------|
| Amplitude         | Hosted           | Browser or service account | ✓                     | ✓                     |
| Clamp             | Hosted           | Browser               | ✓                     | ✓                     |
| Databuddy         | Hosted           | Browser or API key    | ✓ (you allow it)      | ✓                     |
| Fathom            | Community only   |                       |                       |                       |
| Google Analytics  | You run it       | Google Cloud set-up   | A few settings ¹      | ✓                     |
| Matomo            | In your Matomo   | OAuth client or token | If an admin allows it | ✗ (Cloud is paid) ²   |
| Microsoft Clarity | You run it       | Browser               | AI topic reports only | ✓                     |
| Mixpanel          | Hosted           | Browser or service account | ✓                     | ✓                     |
| OpenPanel         | Hosted           | Token                 | ✓                     | ✗ (30-day trial) ²    |
| Pirsch            | Community only   |                       |                       |                       |
| Plausible         | Hosted           | Browser               | ✗                     | ✗ (30-day trial)      |
| PostHog           | Hosted           | Browser or API key    | ✓                     | ✓                     |
| Privytics         | Hosted           | Browser or token      | ✓                     | ✓                     |
| Rybbit            | Hosted           | Browser or API key    | ✓                     | ✗ (7-day trial) ²     |
| Simple Analytics  | Hosted           | Browser               | ✓                     | ✓                     |
| Swetrix           | You run it       | API key               | ✓ (off by default)    | ✗ (14-day trial) ²    |
| Umami             | Hosted           | API key               | ✗                     | ✗ (Pro and up) ²      |
| Vercel Analytics  | Hosted ³         | Browser               | ✓                     | ✓                     |

¹ The server Google documents. Annotations, custom dimensions and key events, off by default. ² Free if you host the software yourself. ³ One server for the whole Vercel platform. For web analytics it can only turn it on, but its other tools can change projects and settings, and even buy domains.

"Hosted" means the vendor runs it and you paste one address into your assistant. "You run it" means a program on your computer or your own server.

## What to look at

**Sign-in.** With browser sign-in you approve access once and there is no key to copy or leak. An API key works in more places, such as scripts, but you have to store it safely. Google's server needs a Google Cloud project with two APIs enabled before the first question.

**Read or write.** A read-only server is the safer choice if you only want answers. Write access lets the assistant build a dashboard or create a project for you. Check whether it can also delete things: some servers can.

**Who sees the data.** Whatever the assistant reads goes to the company behind the assistant. If you store names or emails in user profiles, read the vendor's notes on that before you connect.

**Installation help.** A few servers also help to add tracking to your code. Simple Analytics and Clamp do it, PostHog has a separate setup wizard, and Privytics can create the project, return the code for your framework and check that events arrive.

## Which one fits

- You already use one of these tools: use its own server. The differences above are rarely a reason to move.
- You want simple web traffic numbers, read only: Plausible, or Umami if you host it yourself.
- You need experiments and feature flags too: PostHog, Mixpanel or Amplitude.
- You want large free volumes: Amplitude includes 2M events a month, PostHog and Mixpanel 1M, Clamp 100,000.
- You want traffic and product analytics without analytics cookies, on a free plan, with the data in the EU: that is what Privytics is for. The free plan covers one project and 10,000 events a month. [Set it up from Claude, ChatGPT, Cursor or VS Code](/docs/mcp).

## How we checked

We read each vendor's documentation, pricing page or public repository. We did not connect to every server, so this is what the vendors document, not a test of answer quality. For Fathom we searched its site, changelog and code repositories and found nothing official on that date, only [a community server](https://github.com/mackenly/mcp-fathom-analytics). Pirsch lists a community one in its own docs.

Sources: [Amplitude](https://amplitude.com/docs/amplitude-ai/amplitude-mcp), [Clamp](https://clamp.sh/docs/mcp/setup), [Databuddy](https://www.databuddy.cc/docs/api/mcp), [Google Analytics](https://github.com/googleanalytics/google-analytics-mcp), [Matomo](https://matomo.org/faq/how-to/how-to-configure-the-matomo-mcp-server/), [Microsoft Clarity](https://learn.microsoft.com/en-us/clarity/third-party-integrations/clarity-mcp-server), [Mixpanel](https://docs.mixpanel.com/docs/mcp), [OpenPanel](https://openpanel.dev/docs/mcp), [Pirsch](https://docs.pirsch.io/integrations/mcp), [Plausible](https://plausible.io/docs/mcp), [PostHog](https://posthog.com/docs/model-context-protocol), [Rybbit](https://rybbit.com/docs/mcp), [Simple Analytics](https://docs.simpleanalytics.com/mcp), [Swetrix](https://swetrix.com/docs/mcp), [Umami](https://docs.umami.is/docs/cloud/mcp), [Vercel](https://vercel.com/docs/agent-resources/vercel-mcp/tools/web-analytics).

Something changed? Write to [hello@privytics.com](mailto:hello@privytics.com) and we will correct it.

## FAQ

### Does Plausible have an MCP server?

Yes. Plausible has an official hosted server at `https://plausible.io/mcp`. It is read only, uses browser sign-in and is included on all plans. Some lists still say that only community versions exist.

### Does Umami have an MCP server?

Yes, an official read-only one. On Umami Cloud it needs an API key, which comes with the Pro plan and above. If you host Umami yourself, it is included from version 3.4.0 and you switch it on.

### Can I connect Google Analytics to Claude or ChatGPT?

Yes. The official server that Google documents is one you run yourself, and it needs a Google Cloud project with credentials. Google also has hosted endpoints, but on 28 December 2026 its Analytics guide did not describe them. The hosted tools in the table need only an address and a sign-in or a key.

### Which analytics tools include MCP on a free plan?

Amplitude, Clamp, Databuddy, Google Analytics, Microsoft Clarity, Mixpanel, PostHog, Privytics, Simple Analytics and Vercel Analytics, as documented on 28 December 2026.
