---
slug: self-host-privytics
title: "How to self-host Privytics on your own server"
description: "Privytics is open source and free to self-host with no event limit. Every step: build the images, start it, create your account and send the first event."
date: 2026-12-28
updated: 2026-12-28
tag: Guide
---

Yes, you can run Privytics on your own server. It is open source (AGPL-3.0), it is free, and it has no event limit, no licence key and no paid features held back. You build two Docker images from our [public code](https://github.com/sergiarguimbau/privytics), the installer writes the configuration, and Docker Compose starts everything.

We tested the installation on 28 December 2026: from a clean copy of the code to the first visit on the dashboard.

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

- A Linux server with 8 GB of RAM. In our test the running system used about 2 GB, but building the dashboard needs much more.
- A domain that points to the server, such as `analytics.example.com`, with ports 80 and 443 open.
- [Docker](https://docs.docker.com/engine/install/) with Compose, [Bun](https://bun.sh) for the installer (it needs `unzip`), and Git. Run every command as root or as a user in the `docker` group.

## 1. Build the images

```bash
cd ~
git clone --depth 1 https://github.com/sergiarguimbau/privytics.git
cd privytics
docker build -f apps/api/Dockerfile -t privytics-api .
docker build -f apps/start/Dockerfile -t privytics-dashboard .
```

Run the builds one after the other, before you start anything else on the server.

## 2. Create the configuration

Use your own domain here:

```bash
bun self-hosting/cli/src/main.ts init --yes \
  --dir ~/privytics-server \
  --domain https://analytics.example.com
```

The installer comes from OpenPanel, the engine Privytics is built on, so its messages say "OpenPanel". Ignore its last line, `openpanel up`: step 3 starts everything. It writes a `docker-compose.yml`, a `.env` file with new secrets, and the settings for the web server, which gets the HTTPS certificate by itself. It also prints an address and a password for the queue dashboard, an optional page that needs its own DNS record.

By default the file points to OpenPanel's images. Change it to the ones you built:

```bash
cd ~/privytics-server
sed -i -e 's#lindesvard/openpanel-api:3#privytics-api#' \
  -e 's#lindesvard/openpanel-dashboard:3#privytics-dashboard#' docker-compose.yml
```

Skip this and you will be running OpenPanel, not Privytics.

## 3. Start it

```bash
docker compose up -d
docker compose ps
```

The first start creates the databases and takes a minute or two. When the services say `healthy`, open your domain. `op-proxy` has no health check, so it only says `Up`.

## 4. Create your account

Open `https://analytics.example.com/onboarding` and sign up. The first account is always allowed. After that, sign-up is closed and new people need an invitation from you, so create yours straight away.

To let anyone register, set `ALLOW_REGISTRATION="true"` in `.env` and run `docker compose up -d` again.

## 5. Add the script to your site

Create a project, copy its client ID and use your own domain in both places. The snippet on the install page loads the script from privytics.com; your server has its own copy at `/op1.js`:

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
<script src="https://analytics.example.com/op1.js" defer></script>
```

The SDKs work too: set `apiUrl` to the same address. For Next.js and Astro, also set `scriptUrl` to `https://analytics.example.com/op1.js`, or your visitors will load the script from another server. Our [setup guides](/for) show the code for each framework. They use our addresses, so replace them with yours.

## Updates and backups

Make a backup before every update. Docker puts the folder name in front of each volume, so your events are in `privytics-server_op-ch-data` and your accounts and projects in `privytics-server_op-db-data`. Stop the system first, so that the copy is complete:

```bash
cd ~/privytics-server && docker compose stop
mkdir -p ~/privytics-backup
for volume in op-ch-data op-db-data; do
  docker run --rm -v "privytics-server_${volume}:/from:ro" -v "$HOME/privytics-backup:/to" \
    alpine tar czf "/to/${volume}.tar.gz" -C /from .
done
cp .env docker-compose.yml ~/privytics-backup/
```

Copy that folder to another machine. The `.env` file matters too, because it holds the key that protects stored credentials.

Then get the new code, build the images and start:

```bash
cd ~/privytics && git pull
docker build -f apps/api/Dockerfile -t privytics-api .
docker build -f apps/start/Dockerfile -t privytics-dashboard .
cd ~/privytics-server && docker compose up -d
```

Keep the system stopped while the images build, because 8 GB may not be enough for both. Visits in that time are not counted. Database changes are applied on start.

- **Check for new settings.** Before you start, run `git diff ORIG_HEAD -- self-hosting` in `~/privytics`. If the Compose or `.env` template changed, make the same changes in `~/privytics-server`.
- **Free the disk.** When the new version works, remove the old files with `docker image prune -f` and `docker builder prune -f`.
- **Never run `docker compose down -v`.** The `-v` deletes your data.

## What is different from the hosted service

- **Email is optional.** Without it you can still invite people by copying the invite link, but password resets need email. Add `RESEND_API_KEY` from [Resend](https://resend.com), or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and `SMTP_PASS`, to `.env`. Always set `EMAIL_SENDER` to an address on your own domain, because the default sender is ours. Then run `docker compose up -d`.
- **The AI assistant needs your own key** from OpenAI or Anthropic. Add `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` to `.env` and run `docker compose up -d`.
- **No billing.** There are no plans, no event cap, and history is never deleted for you.
- **Nothing is reported to us.** Your copy does not send usage data to Privytics or OpenPanel.

## If you want something easier to host

[Umami](/blog/privytics-vs-umami) needs only a database and has a ready-made image. [OpenPanel](/blog/privytics-vs-openpanel) has more self-hosting documentation and free ready-made images of its version 2. On 28 December 2026 the images of version 3, the engine Privytics is built on, were for its paying supporters. Both are good choices.

## Licence

The AGPL-3.0 lets you use, change and run Privytics, also for a business. If you change the code and let other people use your version over a network, you must offer them its source. This is a summary, not legal advice.

Privytics is an independent service and is not affiliated with, endorsed by, or sponsored by OpenPanel.
