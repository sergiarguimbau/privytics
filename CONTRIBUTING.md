# Contributing

Bug reports, ideas and pull requests are welcome. For anything larger than a
small fix, open an issue first so we can agree on it.

If the change would help every OpenPanel user and not only Privytics, propose it
to [OpenPanel](https://github.com/Openpanel-dev/openpanel) too. We get it back
with their next release.

## Run it on your computer

A Bun monorepo. It needs Bun 1.4.4 (`.bun-version`), Node 24.22.1 (`.nvmrc`) and
Docker.

```bash
bun install
cp .env.example .env
bun run dock:up          # Postgres, ClickHouse, Redis, Redpanda
bun run codegen          # Prisma client and geo data
bun run migrate:deploy   # once, against the local databases
bun run dev              # API and worker (:3333), dashboard (:3000)
```

The dashboard reads its local settings from `apps/start/.dev.vars`, not from the
root `.env`. Without them it uses the production addresses in
`apps/start/wrangler.jsonc`:

```bash
API_URL=http://localhost:3333
DASHBOARD_URL=http://localhost:3000
```

Before you open a pull request, run `bun run typecheck` and `bun run test`.
`AGENTS.md` describes the code and how to test each part. The Privytics plans are
described in `packages/payments/PRIVYTICS_BILLING.md`.

## Branches

- **`privytics`** is the default branch: an OpenPanel release plus our changes.
  Pull requests go here.
- **`main`** is a clean copy of OpenPanel's `main`. It never receives our
  commits. Do not merge `privytics` into it.

We merge OpenPanel's releases by hand, following
[docs/upstream-sync.md](docs/upstream-sync.md). Package names stay
`@openpanel/*` so that those merges stay small.

## Publish a version

Versions are for people who run Privytics on their own server. They start at
1.0.0 and do not follow OpenPanel's numbers.

1. Push a tag such as `v1.2.3`. The *Docker Build and Push* workflow builds both
   images, installs them on a clean machine, sends a visit, publishes the images
   and drafts a release with the two files the installer downloads.
2. The first time only: run `docker logout ghcr.io` and check that
   `docker pull ghcr.io/sergiarguimbau/privytics-api:1` works, and the same for
   `privytics-dashboard`. If not, make that package public in its settings on
   GitHub.
3. Write the notes in the draft and publish it. People get it when they run the
   installer again.

A version that needs a manual step from them must be a new major version.
