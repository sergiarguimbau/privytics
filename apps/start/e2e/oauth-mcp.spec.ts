// Connecting an MCP client with OAuth, as Claude Code does: register the
// client (DCR), authorize with PKCE, sign in, consent, exchange the code and
// call the MCP with the access token. Every test starts signed out, and as a
// user who has not approved its client yet, so consent is always asked.

import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import {
  apiUrl,
  authPost,
  FRESH_CONTEXT,
  SHOTS_DIR,
  signUpWithEmail,
  submitSignIn,
  totpCode,
  waitForHydration,
  waitForSignInSlot,
  watchIssues,
} from './auth-helpers';
import { expect, test } from './fixtures';

test.use({ storageState: FRESH_CONTEXT });
test.describe.configure({ timeout: 120_000 });

// A loopback redirect, as Claude Code registers. Nothing listens there: the
// test answers the browser's request to it.
const REDIRECT_URI = 'http://127.0.0.1:33418/callback';
const SCOPE = 'privytics offline_access';
const STATE = 'e2e-state';
const TOO_MANY_REQUESTS = 429;
const EXPIRED_SECONDS_AGO = 60;
const MS_PER_SECOND = 1000;
const LEGACY_COOKIE = 'session';
const BETTER_AUTH_COOKIE = 'openpanel.session_token';
const CONSENT_HEADING =
  'An app on your computer (127.0.0.1) wants to connect to your Privytics account';
// Never followed: the test stops at the consent page.
const CHATGPT_REDIRECT_URI =
  'https://chatgpt.com/connector_platform_oauth_redirect';
const CHATGPT_CONSENT_HEADING =
  'ChatGPT wants to connect to your Privytics account';

// A row from before better-auth: keyed by the hash of its cookie, no token.
// Bun's own Postgres client, since the e2e has no driver and psql may be missing.
const INSERT_LEGACY_SESSION = `
const sql = new Bun.SQL(process.env.DATABASE_URL.split('?')[0]);
const { SESSION_ID, USER_ID } = process.env;
await sql\`insert into sessions (id, "userId", "expiresAt") values (\${SESSION_ID}, \${USER_ID}, now() + interval '1 day')\`;
await sql.close();
`;

const mcpUrl = () => `${apiUrl()}/mcp`;

interface NewUser {
  email: string;
  password: string;
}

function newUser(label: string): NewUser {
  return {
    email: `e2e-oauth-${label}-${Date.now()}@example.com`,
    password: `pw-${randomBytes(8).toString('hex')}`,
  };
}

/** Signs a new user up through the API; `client` keeps their session. */
async function createUser(client: APIRequestContext, label: string) {
  const user = newUser(label);
  const response = await signUpWithEmail(client, user);
  expect(response.ok(), await response.text()).toBe(true);
  const body: { user: { id: string } } = await response.json();
  return { ...user, id: body.user.id };
}

/** The account removes itself, with the session `client` holds. */
async function deleteUser(client: APIRequestContext) {
  const response = await client.post(`${apiUrl()}/trpc/user.delete`, {
    data: {},
  });
  expect(response.status()).toBe(200);
}

/** Turns on TOTP through the API, as the setup modal does, and returns the secret. */
async function enableTwoFactor(
  client: APIRequestContext,
  password: string
): Promise<string> {
  // better-auth allows 3 two-factor calls per 10s per IP.
  await waitForSignInSlot();
  const enable = await authPost(client, '/two-factor/enable', { password });
  expect(enable.ok(), await enable.text()).toBe(true);
  const { totpURI }: { totpURI: string } = await enable.json();
  const secret = new URL(totpURI).searchParams.get('secret') ?? '';
  await waitForSignInSlot();
  const verify = await authPost(client, '/two-factor/verify-totp', {
    code: totpCode(secret),
  });
  expect(verify.ok(), await verify.text()).toBe(true);
  return secret;
}

function createLegacySession(userId: string, cookie: string) {
  execFileSync('bun', ['-e', INSERT_LEGACY_SESSION], {
    env: {
      ...process.env,
      SESSION_ID: createHash('sha256').update(cookie).digest('hex'),
      USER_ID: userId,
    },
  });
}

// DCR allows 5 registrations a minute per IP. A new user has approved
// nothing, so the tests that sign one in share a client. Registered before
// `request` holds a session, as an MCP client registers: without cookies.
let newUserClientId: string | undefined;
async function newUserClient(request: APIRequestContext): Promise<string> {
  newUserClientId ??= await registerClient(request);
  return newUserClientId;
}

async function registerClient(
  request: APIRequestContext,
  redirectUri = REDIRECT_URI
): Promise<string> {
  const response = await request.post(`${apiUrl()}/api/auth/oauth2/register`, {
    data: {
      client_name: 'E2E MCP client',
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    },
  });
  if (response.status() === TOO_MANY_REQUESTS) {
    throw new Error(
      'Client registration is rate limited (5 per minute per IP). Wait a minute and rerun.'
    );
  }
  expect(response.ok(), await response.text()).toBe(true);
  const client: { client_id: string } = await response.json();
  return client.client_id;
}

function createPkce() {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

function authorizeUrl(
  clientId: string,
  challenge: string,
  redirectUri: string
): string {
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: SCOPE,
    state: STATE,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    resource: mcpUrl(),
  });
  return `${apiUrl()}/api/auth/oauth2/authorize?${query}`;
}

/** Answers the redirect back to the client and resolves with its URL. */
function captureCallback(page: Page): Promise<URL> {
  return new Promise((resolve) => {
    page.route(`${REDIRECT_URI}**`, (route) => {
      resolve(new URL(route.request().url()));
      return route.fulfill({ status: 200, body: 'Connected' });
    });
  });
}

/**
 * Starts an authorize request without a better-auth session and lands on the
 * login form it sends to. `search` is the signed query, byte for byte.
 */
async function startAuthorize(
  page: Page,
  request: APIRequestContext,
  clientId?: string,
  redirectUri = REDIRECT_URI
) {
  const client = clientId ?? (await registerClient(request, redirectUri));
  const pkce = createPkce();
  await page.goto(authorizeUrl(client, pkce.challenge, redirectUri));
  await expect(page).toHaveURL(/\/login\?.*sig=/);
  await waitForHydration(page);
  await expect(
    page.getByText('Sign in to connect an app to your Privytics account.')
  ).toBeVisible();
  return { clientId: client, pkce, search: new URL(page.url()).search };
}

async function expectConsent(page: Page, heading = CONSENT_HEADING) {
  await expect(page).toHaveURL(/\/oauth\/consent\?.*sig=/, {
    timeout: 20_000,
  });
  await waitForHydration(page);
  await expect(page.getByRole('heading', { name: heading })).toBeVisible();
}

async function signInToConsent(
  page: Page,
  user: { email: string; password: string },
  heading = CONSENT_HEADING
) {
  const response = await submitSignIn(page, user);
  expect(response.ok()).toBe(true);
  await expectConsent(page, heading);
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  const [, payload = ''] = token.split('.');
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
}

function listTools(request: APIRequestContext, accessToken: string) {
  return request.post(mcpUrl(), {
    headers: {
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${accessToken}`,
    },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
  });
}

test('an MCP client connects with OAuth, lists the tools and is disconnected from Connected apps', async ({
  page,
  request,
  seed,
}) => {
  const issues = watchIssues(page);
  const { clientId, pkce } = await startAuthorize(page, request);
  await signInToConsent(page, seed.user);
  await expect(
    page.getByText('Name given by the app: E2E MCP client')
  ).toBeVisible();
  await expect(page.getByText(seed.user.email)).toBeVisible();
  await page.screenshot({ path: `${SHOTS_DIR}/oauth-consent.png` });

  const callback = captureCallback(page);
  await page.getByRole('button', { name: 'Allow', exact: true }).click();
  const redirect = await callback;
  expect(redirect.searchParams.get('state')).toBe(STATE);
  expect(redirect.searchParams.get('iss')).toBe(new URL(apiUrl()).origin);
  const code = redirect.searchParams.get('code');
  expect(code).toBeTruthy();

  const tokenResponse = await request.post(
    `${apiUrl()}/api/auth/oauth2/token`,
    {
      form: {
        grant_type: 'authorization_code',
        code: code ?? '',
        redirect_uri: REDIRECT_URI,
        client_id: clientId,
        code_verifier: pkce.verifier,
        resource: mcpUrl(),
      },
    }
  );
  expect(tokenResponse.ok(), await tokenResponse.text()).toBe(true);
  const tokens: {
    access_token: string;
    refresh_token?: string;
    token_type: string;
  } = await tokenResponse.json();
  expect(tokens.token_type.toLowerCase()).toBe('bearer');
  expect(tokens.refresh_token).toBeTruthy();
  const claims = decodeJwtPayload(tokens.access_token);
  expect(claims.aud).toBe(mcpUrl());
  expect(claims.iss).toBe(new URL(apiUrl()).origin);
  expect(claims.client_id).toBe(clientId);
  expect(String(claims.scope).split(' ')).toContain('privytics');

  const toolsResponse = await listTools(request, tokens.access_token);
  expect(toolsResponse.status()).toBe(200);
  const listed: { result: { tools: { name: string }[] } } =
    await toolsResponse.json();
  const names = listed.result.tools.map((tool) => tool.name);
  expect(names).toContain('list_projects');

  await page.goto(`/${seed.organizationId}/account`);
  await waitForHydration(page);
  await page.getByRole('tab', { name: 'Connected apps' }).click();
  await expect(page).toHaveURL(/\/account\/connected-apps$/);
  // Newest first, so earlier runs' connections of this client name come after.
  const row = page
    .getByRole('listitem')
    .filter({ hasText: 'Name given by the app: E2E MCP client' })
    .first();
  await expect(row).toContainText('An app on your computer (127.0.0.1)');
  await page.screenshot({ path: `${SHOTS_DIR}/oauth-connected-apps.png` });
  await row.getByRole('button', { name: /^Disconnect/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Disconnect this app?' });
  const revoked = page.waitForResponse((response) =>
    response.url().includes('connectedApps.revoke')
  );
  await dialog.getByRole('button', { name: 'Disconnect', exact: true }).click();
  expect((await revoked).ok()).toBe(true);
  await expect(page.getByText('App disconnected')).toBeVisible();

  expect((await listTools(request, tokens.access_token)).status()).toBe(401);
  const refreshed = await request.post(`${apiUrl()}/api/auth/oauth2/token`, {
    form: {
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token ?? '',
      client_id: clientId,
    },
  });
  expect(refreshed.status()).toBe(400);
  expect(await refreshed.json()).toMatchObject({ error: 'invalid_grant' });
  expect(issues.unexpected()).toEqual([]);
});

test('ChatGPT is named on the consent page, with no warning', async ({
  page,
  request,
  seed,
}) => {
  const issues = watchIssues(page);
  await startAuthorize(page, request, undefined, CHATGPT_REDIRECT_URI);
  await signInToConsent(page, seed.user, CHATGPT_CONSENT_HEADING);
  // Enabled once the client's registered redirects are read, which can only
  // lower the trust shown.
  await expect(page.getByRole('button', { name: 'Allow' })).toBeEnabled();
  await expect(
    page.getByRole('heading', { name: CHATGPT_CONSENT_HEADING })
  ).toBeVisible();
  await expect(page.getByText('Check who is asking')).toHaveCount(0);
  await expect(page.getByText('An app on this computer is asking')).toHaveCount(
    0
  );
  await page.screenshot({ path: `${SHOTS_DIR}/oauth-consent-chatgpt.png` });
  expect(issues.unexpected()).toEqual([]);
});

test('Deny sends the client back with access_denied and no code', async ({
  page,
  request,
  seed,
}) => {
  await startAuthorize(page, request);
  await signInToConsent(page, seed.user);

  const callback = captureCallback(page);
  await page.getByRole('button', { name: 'Deny', exact: true }).click();
  const redirect = await callback;
  expect(redirect.searchParams.get('error')).toBe('access_denied');
  expect(redirect.searchParams.get('state')).toBe(STATE);
  expect(redirect.searchParams.get('code')).toBeNull();
});

test('an expired sign-in link says so and drops the OAuth query', async ({
  page,
  request,
  seed,
}) => {
  // Never reaches consent, so the shared client spares a registration.
  await startAuthorize(page, request, await newUserClient(request));
  // Past its expiry, as if the user came back after the 10 minutes. The
  // signature covers `exp`, so the API rejects it like a link that ran out.
  const loginUrl = new URL(page.url());
  const expiredAt =
    Math.floor(Date.now() / MS_PER_SECOND) - EXPIRED_SECONDS_AGO;
  loginUrl.searchParams.set('exp', String(expiredAt));
  // `searchParams.set` re-encodes the query; the repeated `ba_param` keys stay.
  await page.goto(loginUrl.href);
  await waitForHydration(page);

  await submitSignIn(page, seed.user);
  await expect(page).toHaveURL(/\/login\?error=oauth_link_expired$/);
  await expect(
    page.getByText(
      'This sign-in link has expired. Start the connection again from your app.'
    )
  ).toBeVisible();
});

test('signing up from the sign-in page continues to consent', async ({
  page,
  request,
}) => {
  const issues = watchIssues(page);
  const { search } = await startAuthorize(
    page,
    request,
    await newUserClient(request)
  );
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page).toHaveURL(/\/onboarding\?.*sig=/);
  expect(new URL(page.url()).search).toBe(search);
  await waitForHydration(page);
  await expect(
    page.getByText('Create an account to connect an app to Privytics.')
  ).toBeVisible();

  const user = newUser('signup');
  await page.getByLabel('First name').fill('E2E');
  await page.getByLabel('Last name').fill('OAuth');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await waitForSignInSlot();
  const answer = page.waitForResponse((response) =>
    response.url().includes('/api/auth/sign-up/email')
  );
  await page.getByRole('button', { name: 'Create account' }).click();
  const signUp = await answer;
  // An `invalid_signature` here would mean the query lost a byte on the way.
  expect(signUp.ok(), await signUp.text()).toBe(true);
  try {
    await expectConsent(page);
    expect(issues.unexpected()).toEqual([]);
  } finally {
    await deleteUser(page.request);
  }
});

test('two-factor keeps the signed query and continues to consent', async ({
  page,
  request,
}) => {
  const clientId = await newUserClient(request);
  const user = await createUser(request, 'totp');
  try {
    const secret = await enableTwoFactor(request, user.password);
    const { search } = await startAuthorize(page, request, clientId);
    const signIn = await submitSignIn(page, user);
    expect(signIn.ok()).toBe(true);
    await expect(page).toHaveURL(/\/verify\?.*sig=/);
    expect(new URL(page.url()).search).toBe(search);
    await waitForHydration(page);
    await waitForSignInSlot();
    // Six digits submit by themselves.
    await page.locator('input[data-input-otp]').fill(totpCode(secret));
    await expectConsent(page);
  } finally {
    await deleteUser(request);
  }
});

test('a browser with only the legacy session cookie still gets the sign-in form', async ({
  page,
  context,
  baseURL,
  request,
}) => {
  test.skip(!process.env.DATABASE_URL, 'needs DATABASE_URL to seed the row');
  const clientId = await newUserClient(request);
  const user = await createUser(request, 'legacy');
  try {
    const cookie = randomBytes(20).toString('hex');
    createLegacySession(user.id, cookie);
    await context.addCookies([
      { name: LEGACY_COOKIE, value: cookie, url: baseURL ?? '' },
    ]);
    // The cookie is a live session: without the signed query, /login bounces.
    await page.goto('/login');
    await expect(page).not.toHaveURL(/\/login/);
    // Reading it may have handed the browser better-auth's cookie; drop it so
    // only the legacy one is left, which the authorize endpoint does not read.
    await context.clearCookies({ name: BETTER_AUTH_COOKIE });

    const { search } = await startAuthorize(page, request, clientId);
    await page.getByRole('link', { name: 'Create an account' }).click();
    await expect(page).toHaveURL(/\/onboarding\?.*sig=/);
    expect(new URL(page.url()).search).toBe(search);
    await waitForHydration(page);
    await expect(
      page.getByRole('heading', { name: 'Create your account' })
    ).toBeVisible();
    await page.getByRole('link', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/login\?.*sig=/);
    expect(new URL(page.url()).search).toBe(search);
    await waitForHydration(page);

    await signInToConsent(page, user);
  } finally {
    await deleteUser(request);
  }
});
