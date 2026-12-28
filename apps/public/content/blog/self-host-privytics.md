---
slug: self-host-privytics
title: "How to self-host Privytics on your own server"
description: "Privytics is open source and free to self-host with no event limit. One command installs it, with HTTPS included. Also: your own proxy, updates and backups."
date: 2026-12-28
updated: 2026-12-28
tag: Guide
---

Yes, you can run Privytics on your own server, and one command installs it. It is [open source](https://github.com/sergiarguimbau/privytics) (AGPL-3.0), it is free, and it has no event limit, no licence key and no paid features.

```bash
curl -fsSL https://github.com/sergiarguimbau/privytics/releases/latest/download/install.sh | sh
```

## Self-hosted or hosted?

|                     | Your own server        | Our hosted service           |
|---------------------|------------------------|------------------------------|
| Price               | Free, plus your server | Free to 10k events/mo, then from €10/mo |
| Event limit         | None                   | Depends on the plan          |
| History             | As long as you keep it | 12 months free, 5 years paid |
| Where data is stored | Where you choose       | EU                           |
| Updates and backups | You                    | We do them                   |
| Support             | Not included           | By email                     |

Choose your own server if you must keep the data on your own infrastructure, or if you already look after servers. If you only want to avoid the bill, count the cost of the server and your time first: the [hosted plans](/#pricing) start at €0.

## What you need

- A Linux server with 4 GB of RAM, on Intel, AMD or ARM.
- [Docker](https://docs.docker.com/engine/install/) with Compose 2.23.1 or newer. Run the command as root or as a user in the `docker` group.
- A domain that points to the server, such as `analytics.example.com`, with ports 80 and 443 open. Give it only an A record (IPv4). With an AAAA record too, visitors on IPv6 have no country and are counted as one.

No server yet? Run the same command on your own computer and answer `http://localhost` to try it. If something already uses port 80 there, answer `http://localhost:8080`.

## 1. Install it

Run the command above. The installer asks for the address, writes the configuration with new secrets to `~/privytics-server`, downloads the images and starts everything. The certificate for HTTPS comes from Let's Encrypt by itself. The first start creates the databases, so give it a few minutes.

You can also give the address in advance:

```bash
curl -fsSL https://github.com/sergiarguimbau/privytics/releases/latest/download/install.sh | PRIVYTICS_URL=https://analytics.example.com sh
```

If you prefer to read a script before you run it, it is [short and in our repository](https://github.com/sergiarguimbau/privytics/blob/privytics/self-hosting/install.sh).

## 2. Create your account

Open `https://analytics.example.com/onboarding` and sign up straight away. The first account is always allowed. After that, sign-up is closed and new people need an invitation from you.

To let anyone register, set `ALLOW_REGISTRATION=true` in `.env` and run `docker compose up -d` in `~/privytics-server`.

## 3. Add the script to your site

Create a project and copy the code from the install page. It already has your own address, and your server has its own copy of the script:

```html
<script>
  window.op = window.op || function (...args) { (window.op.q = window.op.q || []).push(args); };
  window.op('init', {
    apiUrl: 'https://analytics.example.com/api',
    clientId: 'YOUR_CLIENT_ID',
    trackScreenViews: true,
    trackOutgoingLinks: true,
  });
</script>
<script src="https://analytics.example.com/op1.js" defer async></script>
```

The SDKs work too: set `apiUrl` to the same address. Our [setup guides](/for) show the code for each framework. They use our addresses, so replace them with yours.

## If you already have a web server

Something else may already use ports 80 and 443 on that server. Choose a free local port, and Privytics will listen only there:

```bash
curl -fsSL https://github.com/sergiarguimbau/privytics/releases/latest/download/install.sh | PRIVYTICS_URL=https://analytics.example.com PRIVYTICS_PORT=8080 sh
```

Then send the whole domain to it. In Caddy:

```
analytics.example.com {
  reverse_proxy 127.0.0.1:8080
}
```

In nginx, inside the `server` block that has your certificate:

```nginx
location / {
  proxy_pass http://127.0.0.1:8080;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
}
```

`X-Forwarded-For` carries the visitor's address. Without it, all your visitors look like one.

## Updates

Make a backup and run the installer again. It keeps your settings, downloads the new images and restarts what changed:

```bash
curl -fsSL https://github.com/sergiarguimbau/privytics/releases/latest/download/install.sh | sh
```

It replaces `docker-compose.yml`, so keep your own changes to the services in a `docker-compose.override.yml` next to it. When the new version works, free the disk with `docker image prune -f`.

## Backups

Your events are in the volume `privytics-server_clickhouse` and your accounts and projects in `privytics-server_postgres`. Stop the system first, so that the copy is complete. Visits in that time are not counted.

```bash
cd ~/privytics-server && docker compose stop
mkdir -p ~/privytics-backup
for volume in clickhouse postgres; do
  docker run --rm -v "privytics-server_${volume}:/from:ro" -v "$HOME/privytics-backup:/to" \
    alpine tar czf "/to/${volume}.tar.gz" -C /from .
done
cp .env ~/privytics-backup/
docker compose up -d
```

Copy that folder to another machine. The `.env` file matters too, because it holds the database password and the key that protects stored credentials.

To restore it on a new server, copy the folder there, put the files back **before** you run the installer, and then run it:

```bash
mkdir -p ~/privytics-server && cp ~/privytics-backup/.env ~/privytics-server/
for volume in clickhouse postgres; do
  docker run --rm -v "privytics-server_${volume}:/to" -v "$HOME/privytics-backup:/from:ro" \
    alpine tar xzf "/from/${volume}.tar.gz" -C /to
done
```

Docker then warns that two volumes "already exist". That is expected.

**Never run `docker compose down -v`.** The `-v` deletes your data.

## What is different from the hosted service

- **Email is optional.** Without it you can still invite people by copying the invite link, but password resets need email. Add `RESEND_API_KEY` from [Resend](https://resend.com), or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and `SMTP_PASS`, to `.env`, and set `EMAIL_SENDER` to an address on your own domain. Put the SMTP password in single quotes. Then run `docker compose up -d`.
- **The AI assistant needs your own key** from OpenAI or Anthropic. Add `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` to `.env` and run `docker compose up -d`.
- **AI apps connect with a token.** Claude Code, Cursor and other MCP clients that can send a header work with a token. The address and an example are in the project settings, under MCP. ChatGPT, and Claude on the web for most accounts, connect only by signing in, which works only on our hosted service.
- **No billing.** There are no plans, no event cap, and history is never deleted for you.
- **Nothing is reported to us.** Your copy does not send usage data to Privytics or OpenPanel. It connects to the outside to download the location database every week, and for what you turn on yourself.

Countries and cities come from GeoLite2 data created by MaxMind, available from [maxmind.com](https://www.maxmind.com). Your server downloads its own copy from [a community copy on GitHub](https://github.com/GitSquared/node-geolite2-redist), or from MaxMind itself if you add a free `MAXMIND_LICENSE_KEY` to `.env`.

## If you want something smaller

Privytics runs nine services, because it keeps every event for reports you have not thought of yet. If you only need page views, [Umami](/blog/privytics-vs-umami) needs just a database. [OpenPanel](/blog/privytics-vs-openpanel), the engine Privytics is built on, has more self-hosting documentation. Both are good choices.

## Licence

The AGPL-3.0 lets you use, change and run Privytics, also for a business. If you change the code and let other people use your version over a network, you must offer them its source. This is a summary, not legal advice.

Privytics is an independent service and is not affiliated with, endorsed by, or sponsored by OpenPanel.
