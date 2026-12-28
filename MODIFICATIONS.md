# Modifications

Privytics is an independent, commercially hosted service built on the
open-source **OpenPanel** analytics engine
(https://github.com/Openpanel-dev/openpanel), which is licensed under the
GNU AGPL-3.0.

Privytics is not affiliated with, endorsed by, or sponsored by OpenPanel.
"OpenPanel" is a trademark of its respective owner and is used here only to
factually describe the origin of this software.

In accordance with the AGPL-3.0, the complete corresponding source code of the
version we operate is published at:
https://github.com/sergiarguimbau/privytics

## Summary of changes from upstream

- Rebranded the dashboard and transactional emails to Privytics (name, logo,
  teal colours, domain, page titles). Internal `@openpanel/*` package names are
  unchanged.
- Replaced OpenPanel's marketing site at `apps/public` with Privytics's own
  marketing, legal, and docs site.
- Repointed every first-party service reference from `openpanel.dev` to
  Privytics hosts: the web install snippet, tracking script (`op1.js`), SDK and
  proxy defaults, dashboard and share-page URLs, support and sender emails,
  notification bot identity, the API error page, health check, and outbound
  user agents. The install snippet always sets `apiUrl`: our ingestion host on
  the hosted service, the install's own address when self-hosted. No data is
  routed to OpenPanel.
- Removed OpenPanel's own promotional surfaces from the app: the "Support
  OpenPanel" sponsorship prompt, the OpenPanel Cloud and competitor-comparison
  links, and OpenPanel's social links and company address in email templates.
- Removed the upstream telemetry ping that POSTed the organization's domain and
  total event count to `api.openpanel.dev` (disabled in
  `packages/core/src/modules/misc/misc.service.ts`).
- Removed the Userjot feedback widget (upstream's
  `apps/start/src/components/feedback-widget-scripts.tsx`), which sent user id,
  name and email to a third party; feedback is a plain email link instead.
- Removed upstream's trial wind-down cron, which could block ingestion and
  schedule an organization's data for deletion, and the save-discount offer in
  the cancel flow. Privytics has no trial.
- The AI assistant, MCP server and two-factor issuer identify as Privytics, and
  the assistant points customers at Privytics support and hosts.
- Kept links to OpenPanel's documentation intact as nominative references: the
  shared SDK and self-hosting guides point to `openpanel.dev/docs`. The MCP
  settings tab links our own guides at `privytics.com/docs/chatgpt`,
  `privytics.com/docs/cursor` and `privytics.com/docs/mcp`.
  Getting-started and install pages point to our own docs so they show the
  correct ingestion host. Self-hosting the fork remains supported.
- Visits from automated browsers are not counted: the web SDK sends nothing
  while `navigator.webdriver` is on, and the ingest treats `HeadlessChrome` as
  a bot. On localhost both still count, so an automated test can check an
  installation.
- Demo mode (`DEMO_USER_ID`) refuses every mutation, not only the signed-in
  ones, and the dashboard shows a notice and hides what a visitor cannot use.
- Added a permanent free tier and Privytics pricing: 10,000 events a month for
  a user's first organization, hard-capped at ingestion, with session replay
  and the AI chat on paid plans only.
- Added plan-based data retention: 12 months on the free plan, 5 years on paid
  plans.
- Added per-stack setup guides under `/for` (17 SDKs and 4 project types) on the
  marketing site, written from the upstream OpenPanel SDK docs and verified
  against the published packages. `llms.txt` is generated from the same content
  so it cannot drift from the pages that actually exist.
- Pinned the worker's cron patterns to UTC (`packages/core/src/jobs/schedulers.ts`). The salt-rotation job previously
  followed the host timezone, which would have made the published "rotates at
  midnight UTC" claim depend on server configuration.
- Added an OAuth authorization server so MCP clients such as Claude connect
  with the user's own account instead of a pasted token. It is built on
  better-auth's `@better-auth/oauth-provider` and `@better-auth/mcp` plugins
  and runs only when `API_URL` is the root of an https (or loopback) origin
  and `DASHBOARD_URL` is set:
  dynamic client registration with size limits, one recipient per client
  (Claude, ChatGPT, this computer, VS Code, Cursor or a single origin) and a daily purge of clients
  nobody approved,
  PKCE, access tokens bound to the MCP URL, discovery documents,
  revocation of connected assistants on a password reset or a two-factor
  change, and a Connected apps tab in account settings to see and disconnect
  them, also at `/connected-apps` for someone who has no organization yet
  (`packages/core/src/modules/auth/src/oauth-provider.ts`,
  `packages/core/src/modules/connected-apps/`,
  `apps/start/src/components/settings/connected-apps.tsx`).
  `openpanel doctor` says when
  it is off because `API_URL` has a path or is not https
  (`self-hosting/cli/src/doctor/checks.ts`).
- The MCP server accepts those OAuth access tokens: each one acts as its user,
  who must still have approved the client, and every call reaches only the
  projects that user can see, with the organization taken from the project
  the call names (`packages/core/src/modules/mcp/src/oauth.ts`). A failed sign-in
  returns a `WWW-Authenticate` challenge that points clients at the discovery
  document. The `base64(clientId:clientSecret)` token still works in an
  `Authorization: Bearer` header; a token in the URL (`?token=`) is no longer
  accepted (`packages/core/src/modules/mcp/mcp.routes.ts`). The MCP settings tab and the
  onboarding card no longer show URLs with a token: they give the plain URL
  and assume sign-in with OAuth, so an install where OAuth is off can only use
  the header example under "Advanced: API token".
- The MCP server has three onboarding tools: `create_project` (creates the
  user's workspace and project through the existing onboarding rules, so only
  the first workspace a user owns gets the free plan and the one-project limit
  still applies), `get_install_snippet` and `check_events`
  (`packages/core/src/modules/mcp/src/tools/setup.ts`); `list_projects` also
  reports each workspace's plan and whether a project can be added. Workspaces
  created this way carry the attribution of the assistant whose OAuth client
  asked (`utmSource` `claude`, `chatgpt`, or `mcp` for any other). No tool
  returns a client secret or a checkout link: a server or app SDK gets its
  secret from a client created in the dashboard, and plan limits point to the
  public pricing page. Event and session rows leave out profile and session
  ids, and group members their email, unless the caller asks for those fields.
  The install
  snippets moved to `packages/shared/src/install-snippets.ts`, so the dashboard
  and the MCP serve the same code.
- Every MCP tool has our own description, checked against the query it runs: what
  it returns and in which unit, when to use it, which other tool covers the next
  case, and its limits (`packages/core/src/modules/mcp/src/tools`).
- A password reset signs out every session of the user
  (`revokeSessionsOnPasswordReset` in
  `packages/core/src/modules/auth/src/better-auth.ts`). Google and GitHub
  sign-in keep no provider tokens and no profile picture, and migration
  `20261204120000_drop_social_provider_tokens` clears the ones stored before.
- Deleting a project also deletes its session replay chunks and its Search
  Console data from ClickHouse (`deleteFromClickhouse`).
- The web SDK starts the session replay recorder only once it is enabled: a
  site that constructs it with `disabled: true` records nothing until
  `ready()` (`packages/sdks/web/src/index.ts`).
- Database driver errors are logged without the values they quote
  (`packages/db/src/logger.ts`).
- A bounce is a session with fewer than 2 page views, less than 10 seconds
  between its first and last event, and no revenue, after Google Analytics 4's
  engaged session. Upstream counts every session with fewer than 2 page views,
  however long it lasts
  (`packages/core/src/modules/session/session.constants.ts`).
- Without a Search Console OAuth client (`GSC_GOOGLE_REDIRECT_URI` and the
  Google client), the dashboard hides the SEO page link and the Google Search
  settings tab, and neither the MCP server nor the assistant offers Search
  Console tools or pages.
- Our own self-hosting install: `self-hosting/install.sh` and
  `self-hosting/docker-compose.yml`, with images published at
  `ghcr.io/sergiarguimbau/privytics-api` and `privytics-dashboard`. Those images
  do not contain MaxMind's GeoLite2 databases, because their licence does not
  let us hand them on: each install downloads its own copy
  (`SKIP_GEO_DOWNLOAD` in `apps/api/Dockerfile`), and the API reads them again
  every hour. OpenPanel's installer in `self-hosting/cli` is unchanged.
- Self-hosted dashboards give install snippets that load `op1.js` from the
  install itself, not from privytics.com (`selfHostedScriptUrl` in
  `packages/shared/src/install-snippets.ts`). Their emails and sign-up page do
  not point to our support or our terms, and their MCP pages show the token
  route, because sign-in needs the API at the root of a domain.
- When the API and the dashboard share a host, the session cookie stays on that
  host instead of its parent domain
  (`packages/core/src/modules/auth/src/cookie-domain.ts`).
- Deployment and operations configuration is maintained in a separate,
  arm's-length repository.

## Copyright

- Original work: Copyright (c) OpenPanel contributors. Licensed under AGPL-3.0.
- Modifications: Copyright (c) 2026 Privytics. Licensed under AGPL-3.0.

First modified: 2026-07.
