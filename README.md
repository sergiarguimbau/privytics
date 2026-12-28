# Privytics

[![mcptry](https://mcptry.com/badge/com.privytics/mcp)](https://mcptry.com/servers/com.privytics/mcp)

**Web and product analytics without cookies.** See where your visitors come
from, then what they do in your product. Privytics sets no cookies and stores
nothing on your visitors' devices, so anonymous analytics usually needs no
cookie banner.

[Website](https://privytics.com) ·
[Live demo](https://demo.privytics.com) ·
[Docs](https://privytics.com/docs) ·
[Run it on your own server](#on-your-own-server)

[![The Privytics overview: visitors, sessions, revenue, sources and pages of an online shop](.github/images/overview.webp)](https://demo.privytics.com)

*The [live demo](https://demo.privytics.com) needs no account. Its shop is
invented and so is its data.*

## What it does

- **Your traffic, live.** Visitors, pages, sources, campaigns, countries and
  devices on one page.
- **What people do.** Send your own events and see where people drop out of a
  sign-up or a checkout. If you identify your signed-in users, also see who
  comes back and what each one did.
- **Answers from your AI assistant.** Connect Claude, ChatGPT, Cursor or any
  other MCP client and ask about your data in plain words.
  [How to connect it](https://privytics.com/docs/mcp).
- **Numbers that mean something.** Known robots and automated browsers are left
  out. A visit to a single page is not a bounce if anything else happens on it
  10 seconds or more after it opened.
  [How we count](https://privytics.com/docs/metrics).
- **Works with your stack.** One script tag, or SDKs for JavaScript, React
  Native, iOS, Android, Python and more. [Setup guides](https://privytics.com/for).

| Where a checkout loses people | Who is on the site now |
|---|---|
| ![A funnel with the four steps of a checkout, and the same funnel by device](.github/images/funnel.webp) | ![A world map with the latest visits and events](.github/images/realtime.webp) |

## Start using it

### On our servers

[Create an account](https://app.privytics.com/onboarding). The free plan has no
time limit and needs no card: 10,000 events a month, one project and 12 months
of history. Paid plans start at €10 a month. Your analytics data is stored in
the EU. [Prices](https://privytics.com/#pricing)

### On your own server

```bash
curl -fsSL https://github.com/sergiarguimbau/privytics/releases/latest/download/install.sh | sh
```

You need a Linux server with 4 GB of memory, [Docker](https://docs.docker.com/engine/install/)
and a domain that points to the server. The installer asks for the address,
starts everything and gets the HTTPS certificate. Run it again to update.

To try it on your own computer first, answer `http://localhost`.

It is free, with no event limit and no licence key, and it reports nothing to us.
One thing works only on our servers: signing in from ChatGPT or Claude on the
web. Claude Code, Cursor and others connect to your own server with a token. The
[self-hosting guide](https://privytics.com/blog/self-host-privytics) covers
backups, email and using your own web server.

## Why not use OpenPanel directly?

Privytics is built on [OpenPanel](https://github.com/Openpanel-dev/openpanel),
so it is a fair question. Most of the code here is theirs, and they are the
better choice if:

- you want new features first. They write the engine, and we merge their
  releases later, by hand;
- you want the larger community and more documentation;
- you run many small sites on a hosted plan. Theirs all include unlimited
  projects;
- you maintain an open-source project. They have a
  [free plan](https://openpanel.dev/open-source) for those.

Privytics is worth a look if:

- you want a hosted free plan that does not end, or
  [lower prices in euros](https://privytics.com/blog/privytics-vs-openpanel) up
  to 10 million events a month;
- you want to connect Claude, ChatGPT or Cursor to our hosted service by
  signing in, without copying a token;
- you prefer our way of counting bounces and robots;
- you want to self-host with one command and no usage reports. OpenPanel's
  self-hosted version sends its address and event count to OpenPanel unless you
  turn that off.

[MODIFICATIONS.md](MODIFICATIONS.md) lists everything we changed.

## Help

- Something broken, or an idea: [open an issue](https://github.com/sergiarguimbau/privytics/issues).
- A security problem: [report it privately](SECURITY.md).
- Your account on our servers: hello@privytics.com. Our support covers the
  hosted service, not your own server, but issues are welcome from everyone.
- Working on the code: [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[GNU AGPL-3.0](LICENSE.md), the same as OpenPanel. This repository is the source
of the version we run.

Privytics is an independent service and is not affiliated with, endorsed by, or
sponsored by OpenPanel. "OpenPanel" is a trademark of its owner, used here only
to say where this software comes from. See [TRADEMARK.md](TRADEMARK.md).
