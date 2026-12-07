// The OAuth authorization server for MCP, built the way the API builds it and
// run against the migrated test database: registration, authorize, sign-in
// with the signed query, consent, token exchange and the revocations.

import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { testCoreConfig } from '../../../../test/config-fixture';
import { stubAppDeps } from '../../../../test/http-fixtures';
import { testServiceDeps } from '../../../../test/service-deps';
import type { ServiceDeps } from '../../../services';

const sentEmails: { url: string }[] = [];
const sendEmail = mock(
  (_template: string, options: { data: { url: string } }) => {
    sentEmails.push({ url: options.data.url });
    return Promise.resolve();
  }
);
mock.module('../../../clients/email', () => ({ sendEmail }));

const API_URL = 'http://localhost:3999';
const DASHBOARD_URL = 'http://dashboard.test';
const MCP_URL = `${API_URL}/mcp`;
const LOOPBACK_REDIRECT = 'http://127.0.0.1/callback';
const CLAUDE_REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
const CLAUDE_COM_REDIRECT = 'https://claude.com/api/mcp/auth_callback';
const CHATGPT_REDIRECT =
  'https://chatgpt.com/connector_platform_oauth_redirect';
const CHATGPT_CONNECTOR_REDIRECT =
  'https://chatgpt.com/connector/oauth/oauth-provider-test';
const UNTRUSTED_REDIRECT = 'https://app.untrusted.test/callback';
const CLIENT_NAME = 'oauth-provider-test';
const PREFIX = 'oauth-provider-test';
const PASSWORD = 'correct horse battery';
const SCOPE = 'privytics offline_access';
/** What our 401 challenge and resource metadata ask for. */
const MCP_SCOPE_ONLY = 'privytics';
const VSCODE_LOOPBACK_REDIRECT = 'http://127.0.0.1:33418/';
const CURSOR_WEB_REDIRECT = 'https://www.cursor.com/agents/mcp/oauth/callback';
/**
 * What the clients the docs name send to the registration endpoint, without
 * their `client_name`, so the clean-up finds the rows. Claude Code's and VS
 * Code's are copied from Claude Code 2.1 and VS Code 1.140. OpenAI does not
 * publish ChatGPT's, so it is tried with and without a client secret. The
 * Cursor desktop app registers its web and loopback callbacks together, as
 * docs.grok.com/build/agents-window/mcp says; older versions used a custom
 * scheme.
 */
const DOCUMENTED_CLIENTS = {
  claude: {
    redirect_uris: [CLAUDE_REDIRECT],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
  },
  claudeCode: {
    redirect_uris: ['http://localhost:54321/callback'],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  },
  chatgpt: {
    redirect_uris: [CHATGPT_REDIRECT],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  },
  chatgptWithSecret: {
    redirect_uris: [CHATGPT_REDIRECT],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'client_secret_post',
  },
  cursor: {
    redirect_uris: [CURSOR_WEB_REDIRECT, 'http://localhost:8787/callback'],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  },
  cursorCustomScheme: {
    redirect_uris: ['cursor://anysphere.cursor-mcp/oauth/callback'],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  },
  vscode: {
    client_uri: 'https://code.visualstudio.com',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    redirect_uris: [
      'https://insiders.vscode.dev/redirect',
      'https://vscode.dev/redirect',
      'http://127.0.0.1/',
      VSCODE_LOOPBACK_REDIRECT,
    ],
    scope: MCP_SCOPE_ONLY,
    token_endpoint_auth_method: 'none',
    application_type: 'native',
  },
};
/** Creating and migrating the test databases on a fresh runner. */
const BOOTSTRAP_TIMEOUT_MS = 30_000;
/** Older than the 24 hours after which an unapproved client is purged. */
const PURGEABLE_CLIENT_AGE_MS = 2 * 24 * 60 * 60 * 1000;
const TOKEN_RATE_LIMIT_DEFAULT = 20;
const REGISTER_RATE_LIMIT = 5;
/** Rate-limit counters live in Redis for a minute; a rerun must not land in them. */
const RUN_OCTETS = `${randomInt(256)}.${randomInt(256)}`;

let deps: ServiceDeps;
let betterAuth: typeof import('./better-auth');
let auth: ReturnType<typeof authAt>;
let ipCounter = 0;

function nextIp(): string {
  ipCounter += 1;
  return `10.${RUN_OCTETS}.${ipCounter}`;
}

function authAt(apiPublicUrl: string | undefined, selfTrackingUrl?: string) {
  const config = testCoreConfig({ dashboardUrl: DASHBOARD_URL });
  const instance = betterAuth.createAuth({
    db: deps.db,
    logger: deps.logger,
    redis: deps.redis,
    config: {
      ...config,
      apiPublicUrl,
      ...(selfTrackingUrl && {
        selfTracking: {
          clientId: 'self-tracking-test',
          clientSecret: 'self-tracking-test',
          apiUrl: selfTrackingUrl,
        },
      }),
      auth: {
        ...config.auth,
        secret: 'test-auth-secret-at-least-32-characters',
        trustedOrigins: [DASHBOARD_URL],
      },
    },
  });
  if (!instance) {
    throw new Error('createAuth returned null with a secret');
  }
  return instance;
}

function authUrl(path: string): string {
  return `${API_URL}${betterAuth.AUTH_BASE_PATH}${path}`;
}

/** A browser on the dashboard calling the API with fetch. */
function post(
  path: string,
  body: unknown,
  { cookie, ip }: { cookie?: string; ip?: string } = {}
): Promise<Response> {
  return auth.handler(
    new Request(authUrl(path), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        origin: DASHBOARD_URL,
        [betterAuth.TRUSTED_IP_HEADER]: ip ?? nextIp(),
        ...(cookie && { cookie }),
      },
      body: JSON.stringify(body),
    })
  );
}

/** An MCP client calling the token endpoint server to server. */
function tokenRequest(
  form: Record<string, string>,
  ip = nextIp(),
  instance = auth
): Promise<Response> {
  return instance.handler(
    new Request(authUrl('/oauth2/token'), {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        [betterAuth.TRUSTED_IP_HEADER]: ip,
      },
      body: new URLSearchParams(form).toString(),
    })
  );
}

function register(
  metadata: Record<string, unknown>,
  { instance = auth, ip = nextIp() } = {}
): Promise<Response> {
  return instance.handler(
    new Request(authUrl('/oauth2/register'), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [betterAuth.TRUSTED_IP_HEADER]: ip,
      },
      body: JSON.stringify({
        client_name: CLIENT_NAME,
        token_endpoint_auth_method: 'none',
        ...metadata,
      }),
    })
  );
}

/** Helpers throw rather than assert: assertions belong to the tests. */
async function ensureStatus(
  response: Response,
  status: number
): Promise<Response> {
  if (response.status !== status) {
    throw new Error(
      `${response.status} instead of ${status}: ${await response.text()}`
    );
  }
  return response;
}

async function registerClient(redirectUri: string): Promise<string> {
  const response = await register({ redirect_uris: [redirectUri] });
  await ensureStatus(response, 201);
  return ((await response.json()) as { client_id: string }).client_id;
}

function cookiesOf(response: Response): string {
  return response.headers
    .getSetCookie()
    .filter((cookie) => !cookie.includes('Max-Age=0'))
    .map((cookie) => cookie.slice(0, cookie.indexOf(';')))
    .join('; ');
}

interface Pkce {
  verifier: string;
  challenge: string;
}

function pkce(): Pkce {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

function authorize(
  params: Record<string, string>,
  headers: Record<string, string> = { accept: 'text/html' }
): Promise<Response> {
  const url = new URL(authUrl('/oauth2/authorize'));
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return auth.handler(
    new Request(url.toString(), {
      headers: { [betterAuth.TRUSTED_IP_HEADER]: nextIp(), ...headers },
    })
  );
}

function validAuthorizeParams(
  clientId: string,
  redirectUri: string,
  challenge: string
): Record<string, string> & { state: string } {
  return {
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: SCOPE,
    state: randomBytes(8).toString('hex'),
    code_challenge: challenge,
    code_challenge_method: 'S256',
  };
}

/** The signed query authorize hands the login page, as the browser keeps it. */
async function signedLoginQuery(params: Record<string, string>) {
  const response = await ensureStatus(await authorize(params), 302);
  const location = response.headers.get('location') ?? '';
  if (!location.startsWith(`${DASHBOARD_URL}/login?`)) {
    throw new Error(`authorize did not go to the login page: ${location}`);
  }
  return new URL(location).search.slice(1);
}

function redirectUrl(body: unknown): URL {
  const { redirect, url } = body as { redirect?: boolean; url?: string };
  if (!(redirect && url)) {
    throw new Error(`not a redirect: ${JSON.stringify(body)}`);
  }
  return new URL(url);
}

interface Connection {
  clientId: string;
  userId: string;
  cookie: string;
  accessToken: string;
  refreshToken: string;
}

/** Signs in from the login page, approves the consent page, redeems the code. */
async function connect(
  email: string,
  clientId: string,
  callbackRedirect = 'http://127.0.0.1:54321/callback',
  signInWith = (oauthQuery: string) =>
    post('/sign-in/email', {
      email,
      password: PASSWORD,
      oauth_query: oauthQuery,
    }),
  scope = SCOPE
): Promise<Connection> {
  const approval = await approve(clientId, callbackRedirect, signInWith, scope);
  const exchange = await ensureStatus(await redeem(approval), 200);
  const tokens = (await exchange.json()) as {
    access_token: string;
    refresh_token: string;
  };
  const user = await deps.db.user.findUniqueOrThrow({ where: { email } });
  return {
    clientId,
    userId: user.id,
    cookie: approval.cookie,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
  };
}

interface Approval {
  clientId: string;
  callbackRedirect: string;
  cookie: string;
  code: string;
  verifier: string;
}

/** `connect` up to the code reaching the app. */
async function approve(
  clientId: string,
  callbackRedirect: string,
  signInWith: (oauthQuery: string) => Promise<Response>,
  scope: string
): Promise<Approval> {
  const { verifier, challenge } = pkce();
  const oauthQuery = await signedLoginQuery({
    ...validAuthorizeParams(clientId, callbackRedirect, challenge),
    scope,
  });
  const signIn = await ensureStatus(await signInWith(oauthQuery), 200);
  const cookie = cookiesOf(signIn);
  let callback = redirectUrl(await signIn.json());
  if (callback.pathname === '/oauth/consent') {
    const consent = await ensureStatus(
      await post(
        '/oauth2/consent',
        { accept: true, oauth_query: callback.search.slice(1) },
        { cookie }
      ),
      200
    );
    callback = redirectUrl(await consent.json());
  }
  const reachedClient =
    `${callback.origin}${callback.pathname}` === callbackRedirect &&
    callback.searchParams.get('iss') === API_URL;
  if (!reachedClient) {
    throw new Error(`the code went elsewhere: ${callback}`);
  }
  return {
    clientId,
    callbackRedirect,
    cookie,
    code: callback.searchParams.get('code') ?? '',
    verifier,
  };
}

function redeem({
  clientId,
  callbackRedirect,
  code,
  verifier,
}: Approval): Promise<Response> {
  return tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: callbackRedirect,
    client_id: clientId,
    code_verifier: verifier,
  });
}

function refresh({ clientId, refreshToken }: Connection): Promise<Response> {
  return tokenRequest({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
  });
}

/** RFC 7009, as an app drops a token it holds. */
function revokeRefreshToken({
  clientId,
  refreshToken,
}: Connection): Promise<Response> {
  return auth.handler(
    new Request(authUrl('/oauth2/revoke'), {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        [betterAuth.TRUSTED_IP_HEADER]: nextIp(),
      },
      body: new URLSearchParams({
        token: refreshToken,
        token_type_hint: 'refresh_token',
        client_id: clientId,
      }).toString(),
    })
  );
}

let userCounter = 0;

async function createUser(): Promise<string> {
  userCounter += 1;
  const id = `${PREFIX}-${userCounter}`;
  const email = `${id}@openpanel.test`;
  const { hashPassword } = await import('./password');
  await deps.db.user.create({
    data: {
      id,
      email,
      name: 'Ada',
      accounts: {
        // better-auth finds the password account by `accountId` = user id.
        create: {
          provider: 'credential',
          accountId: id,
          password: await hashPassword(PASSWORD),
        },
      },
    },
  });
  return email;
}

function jwtClaims(token: string): Record<string, unknown> {
  const [, payload = ''] = token.split('.');
  return JSON.parse(Buffer.from(payload, 'base64url').toString());
}

function consentCount(userId: string, clientId: string): Promise<number> {
  return deps.db.oauthConsent.count({ where: { userId, clientId } });
}

async function cleanUp() {
  await deps.db.oauthClient.deleteMany({ where: { name: CLIENT_NAME } });
  await deps.db.user.deleteMany({
    where: { email: { startsWith: `${PREFIX}-` } },
  });
}

beforeAll(async () => {
  const { bootstrapTestDatabases } = await import(
    '../../../../../../test/bootstrap-databases'
  );
  await bootstrapTestDatabases();
  betterAuth = await import('./better-auth');
  deps = await testServiceDeps();
  await cleanUp();
  auth = authAt(API_URL);
}, BOOTSTRAP_TIMEOUT_MS);

afterAll(cleanUp);

describe('discovery', () => {
  async function routes(apiPublicUrl: string | undefined) {
    const { authRoutes } = await import('../auth.routes');
    const { deps: appDeps } = stubAppDeps();
    return authRoutes({
      ...appDeps,
      auth: authAt(apiPublicUrl),
      config: testCoreConfig({ dashboardUrl: DASHBOARD_URL, apiPublicUrl }),
    });
  }

  test('the generated client has every column the plugins write', async () => {
    // The Prisma adapter checks the schema on each call and throws on drift,
    // which would take sign-in down with it.
    expect(await auth.api.getSession({ headers: new Headers() })).toBeNull();
    expect((await auth.api.getOAuthServerConfig()).issuer).toBe(API_URL);
  });

  test('metadata at the root advertises what an MCP client needs', async () => {
    const response = await (await routes(API_URL)).handle(
      new Request(`${API_URL}/.well-known/oauth-authorization-server`)
    );
    expect(response.status).toBe(200);
    const metadata = (await response.json()) as Record<string, unknown>;
    expect(metadata).toMatchObject({
      issuer: API_URL,
      code_challenge_methods_supported: ['S256'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      registration_endpoint: authUrl('/oauth2/register'),
      authorization_response_iss_parameter_supported: true,
      response_types_supported: ['code'],
    });
    expect(metadata.token_endpoint_auth_methods_supported).toContain('none');
    expect(metadata.scopes_supported).toEqual(['privytics', 'offline_access']);
    expect(metadata).not.toHaveProperty(
      'client_id_metadata_document_supported'
    );
    // Hidden or not handled here, so a client must not be told to use them.
    for (const unserved of [
      'introspection_endpoint',
      'dpop_signing_alg_values_supported',
      'backchannel_logout_supported',
    ]) {
      expect(metadata).not.toHaveProperty(unserved);
    }
    expect(metadata.revocation_endpoint_auth_methods_supported).toContain(
      'none'
    );
  });

  test('without an origin-root API_URL there is no authorization server', async () => {
    const response = await (await routes(undefined)).handle(
      new Request(`${API_URL}/.well-known/oauth-authorization-server`)
    );
    expect(response.status).toBe(404);
    expect((await register({}, { instance: authAt(undefined) })).status).toBe(
      404
    );
  });

  test('only what an MCP client calls is mounted', async () => {
    for (const path of [
      '/token',
      '/oauth2/introspect',
      '/oauth2/userinfo',
      '/oauth2/get-clients',
      '/oauth2/get-consents',
      '/oauth2/delete-consent',
      '/oauth2/create-client',
      '/.well-known/oauth-authorization-server',
    ]) {
      const response = await auth.handler(
        new Request(authUrl(path), {
          headers: { [betterAuth.TRUSTED_IP_HEADER]: nextIp() },
        })
      );
      expect({ path, status: response.status }).toEqual({ path, status: 404 });
    }
    const jwks = await auth.handler(
      new Request(authUrl('/jwks'), {
        headers: { [betterAuth.TRUSTED_IP_HEADER]: nextIp() },
      })
    );
    expect(jwks.status).toBe(200);
  });
});

describe('registration', () => {
  test('a loopback redirect registers a public native client for the MCP', async () => {
    const response = await register({ redirect_uris: [LOOPBACK_REDIRECT] });
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      token_endpoint_auth_method: 'none',
      application_type: 'native',
      scope: SCOPE,
    });
  });

  test('oversized or server-fetched metadata is refused before anything is stored', async () => {
    const cases = [
      {
        redirect_uris: [LOOPBACK_REDIRECT],
        software_statement: 'x'.repeat(17_000),
      },
      {
        redirect_uris: Array.from(
          { length: 6 },
          (_, index) => `http://127.0.0.1/callback/${index}`
        ),
      },
      { redirect_uris: [LOOPBACK_REDIRECT], client_name: 'n'.repeat(101) },
      { redirect_uris: [`${UNTRUSTED_REDIRECT}?${'q'.repeat(2048)}`] },
      {
        redirect_uris: [LOOPBACK_REDIRECT],
        logo_uri: `https://logo.test/${'l'.repeat(2048)}`,
      },
      {
        redirect_uris: [LOOPBACK_REDIRECT],
        backchannel_logout_uri: 'https://logout.test/backchannel',
      },
      {
        redirect_uris: [LOOPBACK_REDIRECT],
        backchannel_logout_session_required: false,
      },
    ];
    const before = await deps.db.oauthClient.count();
    for (const metadata of cases) {
      const response = await register(metadata);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: 'invalid_client_metadata',
      });
    }
    expect(await deps.db.oauthClient.count()).toBe(before);
  });

  test('one address registers at most five clients a minute', async () => {
    const ip = nextIp();
    const statuses: number[] = [];
    for (let index = 0; index <= REGISTER_RATE_LIMIT; index++) {
      statuses.push(
        (await register({ redirect_uris: [LOOPBACK_REDIRECT] }, { ip })).status
      );
    }
    expect(statuses.slice(0, REGISTER_RATE_LIMIT)).toEqual(
      new Array(REGISTER_RATE_LIMIT).fill(201)
    );
    expect(statuses.at(-1)).toBe(429);
  });

  test('the token endpoint allows far more than the default per address', async () => {
    const ip = nextIp();
    for (let index = 0; index <= TOKEN_RATE_LIMIT_DEFAULT; index++) {
      const response = await tokenRequest(
        { grant_type: 'refresh_token', refresh_token: 'x', client_id: 'x' },
        ip
      );
      expect(response.status).not.toBe(429);
    }
  });
});

describe('authorize', () => {
  test('a request that names no resource is bound to the MCP', async () => {
    const clientId = await registerClient(LOOPBACK_REDIRECT);
    const query = new URLSearchParams(
      await signedLoginQuery(
        validAuthorizeParams(
          clientId,
          'http://127.0.0.1:54321/callback',
          pkce().challenge
        )
      )
    );
    expect(query.get('resource')).toBe(MCP_URL);
    expect(query.has('sig')).toBe(true);
  });

  test('a request for the MCP scope alone also asks for a refresh token, unless the client may not have one', async () => {
    const scopeOf = async (clientId: string) =>
      new URLSearchParams(
        await signedLoginQuery({
          ...validAuthorizeParams(
            clientId,
            LOOPBACK_REDIRECT,
            pkce().challenge
          ),
          scope: MCP_SCOPE_ONLY,
        })
      ).get('scope');
    const narrowClientId = await registerClient(LOOPBACK_REDIRECT);
    // Registration grants every scope; a client created for a partner may not.
    await deps.db.oauthClient.update({
      where: { clientId: narrowClientId },
      data: { scopes: [MCP_SCOPE_ONLY] },
    });

    expect(await scopeOf(await registerClient(LOOPBACK_REDIRECT))).toBe(SCOPE);
    expect(await scopeOf(narrowClientId)).toBe(MCP_SCOPE_ONLY);
  });

  test('an invalid request never redirects to a host anyone could register', async () => {
    const clientId = await registerClient(UNTRUSTED_REDIRECT);
    const valid = validAuthorizeParams(
      clientId,
      UNTRUSTED_REDIRECT,
      pkce().challenge
    );
    const { code_challenge: _, ...withoutPkce } = valid;
    for (const params of [
      { ...valid, scope: 'privytics admin' },
      { ...valid, prompt: 'none' },
      { ...valid, code_challenge_method: 'plain' },
      { ...valid, resource: 'https://elsewhere.test/mcp' },
      withoutPkce,
    ]) {
      const response = await authorize(params);
      expect(response.status).toBe(302);
      const location = new URL(response.headers.get('location') ?? '');
      expect(`${location.origin}${location.pathname}`).toBe(
        `${DASHBOARD_URL}/oauth/error`
      );
      expect(location.searchParams.has('error')).toBe(true);
      // Its text comes from whoever built the request.
      expect(location.searchParams.has('error_description')).toBe(false);
    }

    const fromFetch = await authorize(
      { ...valid, scope: 'privytics admin' },
      { accept: 'application/json' }
    );
    expect(redirectUrl(await fromFetch.json()).toString()).toBe(
      `${DASHBOARD_URL}/oauth/error?error=invalid_scope`
    );
  });

  test("the provider's own errors skip the login page, which a signed-in user never sees", async () => {
    const response = await authorize(
      validAuthorizeParams(
        'no-such-client',
        LOOPBACK_REDIRECT,
        pkce().challenge
      )
    );
    expect(response.headers.get('location')).toBe(
      `${DASHBOARD_URL}/oauth/error?error=invalid_client`
    );
  });

  test('a valid request from that host still reaches the login page', async () => {
    const clientId = await registerClient(UNTRUSTED_REDIRECT);
    await signedLoginQuery(
      validAuthorizeParams(clientId, UNTRUSTED_REDIRECT, pkce().challenge)
    );
  });

  test('Claude, ChatGPT and this machine still get their errors', async () => {
    for (const redirect of [
      CLAUDE_REDIRECT,
      CLAUDE_COM_REDIRECT,
      CHATGPT_REDIRECT,
      CHATGPT_CONNECTOR_REDIRECT,
      LOOPBACK_REDIRECT,
    ]) {
      const clientId = await registerClient(redirect);
      const response = await authorize({
        ...validAuthorizeParams(clientId, redirect, pkce().challenge),
        scope: 'privytics admin',
      });
      expect(response.headers.get('location')).toStartWith(
        `${redirect}?error=invalid_scope`
      );
    }
  });

  test('ChatGPT gets an invalid request back with our issuer', async () => {
    const clientId = await registerClient(CHATGPT_REDIRECT);
    const valid = validAuthorizeParams(
      clientId,
      CHATGPT_REDIRECT,
      pkce().challenge
    );
    const { code_challenge: _, ...withoutPkce } = valid;
    for (const params of [
      { ...valid, scope: 'privytics admin' },
      withoutPkce,
    ]) {
      const response = await authorize(params);
      const location = new URL(response.headers.get('location') ?? '');
      expect(`${location.origin}${location.pathname}`).toBe(CHATGPT_REDIRECT);
      expect(location.searchParams.has('error')).toBe(true);
      expect(location.searchParams.get('iss')).toBe(API_URL);
      expect(location.searchParams.get('state')).toBe(valid.state);
    }
  });

  test("another path on Claude's host does not get errors", async () => {
    const redirect = 'https://claude.ai/elsewhere';
    const clientId = await registerClient(redirect);
    const response = await authorize({
      ...validAuthorizeParams(clientId, redirect, pkce().challenge),
      scope: 'privytics admin',
    });
    expect(response.headers.get('location')).toBe(
      `${DASHBOARD_URL}/oauth/error?error=invalid_scope`
    );
  });

  test('localhost under a custom scheme is not this machine', async () => {
    const redirect = 'someapp://localhost/callback';
    const clientId = await registerClient(redirect);
    const response = await authorize({
      ...validAuthorizeParams(clientId, redirect, pkce().challenge),
      scope: 'privytics admin',
    });
    expect(response.headers.get('location')).toBe(
      `${DASHBOARD_URL}/oauth/error?error=invalid_scope`
    );
  });
});

describe('one client, one recipient', () => {
  test('a client mixing recipients, or with a fragment, is refused before anything is stored', async () => {
    const refused = [
      [CLAUDE_REDIRECT, UNTRUSTED_REDIRECT],
      [LOOPBACK_REDIRECT, UNTRUSTED_REDIRECT],
      [CLAUDE_REDIRECT, LOOPBACK_REDIRECT],
      [CLAUDE_REDIRECT, 'https://claude.ai/elsewhere'],
      [UNTRUSTED_REDIRECT, 'https://other.untrusted.test/callback'],
      [UNTRUSTED_REDIRECT, 'https://app.untrusted.test:8443/callback'],
      ['https://vscode.dev/redirect', 'https://vscode.dev/elsewhere'],
      ['https://vscode.dev/redirect', CLAUDE_REDIRECT],
      [CHATGPT_REDIRECT, LOOPBACK_REDIRECT],
      [CHATGPT_REDIRECT, CLAUDE_REDIRECT],
      [CHATGPT_CONNECTOR_REDIRECT, 'https://vscode.dev/redirect'],
      [CURSOR_WEB_REDIRECT, 'https://vscode.dev/redirect'],
      [CURSOR_WEB_REDIRECT, 'https://www.cursor.com/elsewhere'],
      [CURSOR_WEB_REDIRECT, CLAUDE_REDIRECT],
      [CHATGPT_REDIRECT, 'https://chatgpt.com/elsewhere'],
      ['someapp://localhost/callback', 'otherapp://localhost/callback'],
      [`${UNTRUSTED_REDIRECT}#fragment`],
    ];
    // Other suites share this table, so count only this test's clients.
    const clientName = `refused-${randomBytes(6).toString('hex')}`;
    const stored = () =>
      deps.db.oauthClient.count({ where: { name: clientName } });
    for (const redirectUris of refused) {
      const response = await register({
        client_name: clientName,
        redirect_uris: redirectUris,
      });
      expect({ redirectUris, status: response.status }).toEqual({
        redirectUris,
        status: 400,
      });
      expect(await response.json()).toMatchObject({
        error: 'invalid_client_metadata',
      });
    }
    expect(await stored()).toBe(0);
  });

  test('loopback on any host and port, or paths on one origin, still register', async () => {
    for (const redirectUris of [
      [
        'http://127.0.0.1:33418/callback',
        'http://localhost:54321/callback',
        'http://[::1]/callback',
      ],
      [UNTRUSTED_REDIRECT, 'https://app.untrusted.test/other/callback'],
      [CLAUDE_REDIRECT, CLAUDE_COM_REDIRECT],
      [CHATGPT_REDIRECT, CHATGPT_CONNECTOR_REDIRECT],
    ]) {
      const response = await register({ redirect_uris: redirectUris });
      expect({ redirectUris, status: response.status }).toEqual({
        redirectUris,
        status: 201,
      });
    }
  });

  test('every client the docs name registers as it really does', async () => {
    for (const [client, metadata] of Object.entries(DOCUMENTED_CLIENTS)) {
      const response = await register(metadata);
      expect({ client, status: response.status }).toEqual({
        client,
        status: 201,
      });
    }
  });

  test("VS Code's loopback redirect gets a code and a refresh token", async () => {
    const registered = await ensureStatus(
      await register(DOCUMENTED_CLIENTS.vscode),
      201
    );
    const { client_id: clientId } = (await registered.json()) as {
      client_id: string;
    };
    const connection = await connect(
      await createUser(),
      clientId,
      VSCODE_LOOPBACK_REDIRECT,
      undefined,
      MCP_SCOPE_ONLY
    );
    expect(jwtClaims(connection.accessToken).aud).toBe(MCP_URL);
    expect((await refresh(connection)).status).toBe(200);
  });

  test("Cursor's web callback gets a code and a refresh token", async () => {
    const registered = await ensureStatus(
      await register(DOCUMENTED_CLIENTS.cursor),
      201
    );
    const { client_id: clientId } = (await registered.json()) as {
      client_id: string;
    };
    const connection = await connect(
      await createUser(),
      clientId,
      CURSOR_WEB_REDIRECT
    );
    expect(jwtClaims(connection.accessToken).aud).toBe(MCP_URL);
    expect((await refresh(connection)).status).toBe(200);
  });

  test('ChatGPT gets a code and a refresh token, with or without a client secret', async () => {
    for (const metadata of [
      DOCUMENTED_CLIENTS.chatgpt,
      DOCUMENTED_CLIENTS.chatgptWithSecret,
    ]) {
      const registered = await ensureStatus(await register(metadata), 201);
      const { client_id: clientId, client_secret: clientSecret } =
        (await registered.json()) as {
          client_id: string;
          client_secret?: string;
        };
      const secret: Record<string, string> = clientSecret
        ? { client_secret: clientSecret }
        : {};
      const email = await createUser();
      const approval = await approve(
        clientId,
        CHATGPT_REDIRECT,
        (oauthQuery) =>
          post('/sign-in/email', {
            email,
            password: PASSWORD,
            oauth_query: oauthQuery,
          }),
        SCOPE
      );
      const exchange = await ensureStatus(
        await tokenRequest({
          grant_type: 'authorization_code',
          code: approval.code,
          redirect_uri: CHATGPT_REDIRECT,
          client_id: clientId,
          code_verifier: approval.verifier,
          ...secret,
        }),
        200
      );
      const tokens = (await exchange.json()) as {
        access_token: string;
        refresh_token?: string;
      };
      expect(jwtClaims(tokens.access_token).aud).toBe(MCP_URL);
      const refreshed = await tokenRequest({
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh_token ?? '',
        client_id: clientId,
        ...secret,
      });
      expect({ metadata, status: refreshed.status }).toEqual({
        metadata,
        status: 200,
      });
    }
  });

  test('the consent page can read every redirect a client registered', async () => {
    const redirectUris = [
      UNTRUSTED_REDIRECT,
      'https://app.untrusted.test/other/callback',
    ];
    const registered = await ensureStatus(
      await register({ redirect_uris: redirectUris }),
      201
    );
    const { client_id: clientId } = (await registered.json()) as {
      client_id: string;
    };
    const signIn = await post('/sign-in/email', {
      email: await createUser(),
      password: PASSWORD,
    });
    const url = new URL(authUrl('/oauth2/public-client'));
    url.searchParams.set('client_id', clientId);
    const response = await auth.handler(
      new Request(url.toString(), {
        headers: {
          cookie: cookiesOf(signIn),
          [betterAuth.TRUSTED_IP_HEADER]: nextIp(),
        },
      })
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      client_id: clientId,
      redirect_uris: redirectUris,
    });
  });

  test('with consent stored, only the registered redirect gets a code', async () => {
    const clientId = await registerClient(CLAUDE_REDIRECT);
    const { cookie } = await connect(
      await createUser(),
      clientId,
      CLAUDE_REDIRECT
    );
    const authorizeTo = async (redirectUri: string) => {
      const response = await authorize(
        validAuthorizeParams(clientId, redirectUri, pkce().challenge),
        { accept: 'text/html', cookie }
      );
      return new URL(response.headers.get('location') ?? '');
    };
    // With consent stored, Claude gets a code without being asked again...
    const toClaude = await authorizeTo(CLAUDE_REDIRECT);
    expect(`${toClaude.origin}${toClaude.pathname}`).toBe(CLAUDE_REDIRECT);
    expect(toClaude.searchParams.has('code')).toBe(true);
    // ...and nowhere else does.
    const elsewhere = await authorizeTo(UNTRUSTED_REDIRECT);
    expect(`${elsewhere.origin}${elsewhere.pathname}`).toBe(
      `${DASHBOARD_URL}/oauth/error`
    );
    expect(elsewhere.searchParams.has('code')).toBe(false);
  });
});

describe('tokens', () => {
  test('a code from another loopback port redeems for an MCP-bound JWT', async () => {
    const email = await createUser();
    const clientId = await registerClient(LOOPBACK_REDIRECT);
    const connection = await connect(
      email,
      clientId,
      'http://127.0.0.1:61234/callback'
    );

    const claims = jwtClaims(connection.accessToken);
    expect(claims).toMatchObject({
      iss: API_URL,
      aud: MCP_URL,
      sub: connection.userId,
      azp: clientId,
      scope: SCOPE,
    });
    expect(Number(claims.exp) - Number(claims.iat)).toBe(3600);

    const refreshed = await refresh(connection);
    expect(refreshed.status).toBe(200);
    const rotated = (await refreshed.json()) as { refresh_token: string };
    expect(rotated.refresh_token).not.toBe(connection.refreshToken);
  });

  test('a dashboard session carries no JWT', async () => {
    const email = await createUser();
    const signIn = await post('/sign-in/email', { email, password: PASSWORD });
    const session = await auth.handler(
      new Request(authUrl('/get-session'), {
        headers: {
          cookie: cookiesOf(signIn),
          [betterAuth.TRUSTED_IP_HEADER]: nextIp(),
        },
      })
    );
    expect(session.status).toBe(200);
    expect(session.headers.get('set-auth-jwt')).toBeNull();
  });
});

describe('sign-up', () => {
  test('a new account made inside an authorize request continues it', async () => {
    userCounter += 1;
    const email = `${PREFIX}-${userCounter}@openpanel.test`;
    const clientId = await registerClient(LOOPBACK_REDIRECT);
    const connection = await connect(email, clientId, undefined, (oauthQuery) =>
      post('/sign-up/email', {
        email,
        password: PASSWORD,
        name: 'Ada Lovelace',
        firstName: 'Ada',
        lastName: 'Lovelace',
        oauth_query: oauthQuery,
      })
    );
    expect(jwtClaims(connection.accessToken).sub).toBe(connection.userId);
    expect(await consentCount(connection.userId, clientId)).toBe(1);
  });
});

describe('own analytics', () => {
  interface TrackedEvent {
    name: string;
    profileId?: string;
    properties?: Record<string, unknown>;
  }
  const TRACKING_WAIT_MS = 3000;

  async function trackedEvents(
    collected: TrackedEvent[],
    count: number
  ): Promise<TrackedEvent[]> {
    const deadline = Date.now() + TRACKING_WAIT_MS;
    while (collected.length < count && Date.now() < deadline) {
      await Bun.sleep(20);
    }
    return collected;
  }

  test('a sign-up made to connect Claude and the answer are counted on the account', async () => {
    const collected: TrackedEvent[] = [];
    const collector = Bun.serve({
      port: 0,
      async fetch(request) {
        const body = (await request.json()) as { payload: TrackedEvent };
        collected.push(body.payload);
        return Response.json({});
      },
    });
    const dashboardAuth = auth;
    auth = authAt(API_URL, `http://localhost:${collector.port}`);
    try {
      userCounter += 1;
      const email = `${PREFIX}-${userCounter}@openpanel.test`;
      const clientId = await registerClient(CLAUDE_REDIRECT);
      const connection = await connect(
        email,
        clientId,
        CLAUDE_REDIRECT,
        (oauthQuery) =>
          post('/sign-up/email', {
            email,
            password: PASSWORD,
            name: 'Ada Lovelace',
            firstName: 'Ada',
            lastName: 'Lovelace',
            oauth_query: oauthQuery,
          })
      );
      const events = await trackedEvents(collected, 2);
      const assistant = { assistant: 'claude', client: CLIENT_NAME };
      expect(events).toEqual([
        {
          name: 'auth_signup_succeeded',
          profileId: connection.userId,
          properties: { provider: 'email', via: 'assistant', ...assistant },
        },
        {
          name: 'oauth_consent_approved',
          profileId: connection.userId,
          properties: assistant,
        },
      ]);

      collected.length = 0;
      await connect(
        email,
        await registerClient(CLAUDE_REDIRECT),
        CLAUDE_REDIRECT
      );
      expect(
        (await trackedEvents(collected, 1)).map((event) => event.name)
      ).toEqual(['oauth_consent_approved']);
    } finally {
      auth = dashboardAuth;
      collector.stop(true);
    }
  });
});

describe('revocation', () => {
  test("revoking one user's grant leaves another user on the same client connected", async () => {
    const { revokeOAuthGrants } = await import(
      '../../connected-apps/connected-apps.service'
    );
    const clientId = await registerClient(LOOPBACK_REDIRECT);
    const first = await connect(await createUser(), clientId);
    const second = await connect(await createUser(), clientId);

    expect(
      await revokeOAuthGrants(deps.db, { userId: first.userId, clientId })
    ).toBe(1);

    const refused = await refresh(first);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error: 'invalid_grant' });
    expect(await consentCount(first.userId, clientId)).toBe(0);
    expect((await refresh(second)).status).toBe(200);
    expect(await consentCount(second.userId, clientId)).toBe(1);
  });

  test('a code redeemed after a disconnect gets no tokens', async () => {
    const { revokeOAuthGrants } = await import(
      '../../connected-apps/connected-apps.service'
    );
    const email = await createUser();
    const clientId = await registerClient(LOOPBACK_REDIRECT);
    const approval = await approve(
      clientId,
      LOOPBACK_REDIRECT,
      (oauthQuery) =>
        post('/sign-in/email', {
          email,
          password: PASSWORD,
          oauth_query: oauthQuery,
        }),
      SCOPE
    );
    const user = await deps.db.user.findUniqueOrThrow({ where: { email } });

    await revokeOAuthGrants(deps.db, { userId: user.id, clientId });
    const refused = await redeem(approval);

    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error: 'invalid_grant' });
    expect(
      await deps.db.oauthRefreshToken.count({
        where: { userId: user.id, clientId, expiresAt: { gt: new Date() } },
      })
    ).toBe(0);
  });

  test('a client disconnected after a refresh keeps its id through the daily purge', async () => {
    const {
      purgeAbandonedOAuthClients,
      purgeSupersededRefreshTokens,
      revokeOAuthGrants,
    } = await import('../../connected-apps/connected-apps.service');
    const email = await createUser();
    const clientId = await registerClient(LOOPBACK_REDIRECT);
    const connection = await connect(email, clientId);
    const rotation = await ensureStatus(await refresh(connection), 200);
    const { refresh_token: latest } = (await rotation.json()) as {
      refresh_token: string;
    };

    await revokeOAuthGrants(deps.db, { userId: connection.userId, clientId });
    // What an app does next: refresh after the MCP's 401, with the token it
    // holds and, by mistake, the one it replaced.
    for (const refreshToken of [latest, connection.refreshToken]) {
      const refused = await refresh({ ...connection, refreshToken });
      expect(refused.status).toBe(400);
    }
    await deps.db.oauthClient.update({
      where: { clientId },
      data: { createdAt: new Date(Date.now() - PURGEABLE_CLIENT_AGE_MS) },
    });
    await purgeSupersededRefreshTokens(deps.db);
    await purgeAbandonedOAuthClients(deps.db);

    expect(await deps.db.oauthRefreshToken.count({ where: { clientId } })).toBe(
      1
    );
    const reconnected = await connect(email, clientId);
    expect(jwtClaims(reconnected.accessToken).azp).toBe(clientId);
  });

  test('an app that asked for the MCP scope alone keeps its id after a disconnect and its own revocation', async () => {
    const { purgeAbandonedOAuthClients, revokeOAuthGrants } = await import(
      '../../connected-apps/connected-apps.service'
    );
    const email = await createUser();
    const clientId = await registerClient(LOOPBACK_REDIRECT);
    const connection = await connect(
      email,
      clientId,
      undefined,
      undefined,
      MCP_SCOPE_ONLY
    );
    expect(jwtClaims(connection.accessToken).scope).toBe(SCOPE);

    await revokeOAuthGrants(deps.db, { userId: connection.userId, clientId });
    expect((await revokeRefreshToken(connection)).status).toBe(200);
    await deps.db.oauthClient.update({
      where: { clientId },
      data: { createdAt: new Date(Date.now() - PURGEABLE_CLIENT_AGE_MS) },
    });
    await purgeAbandonedOAuthClients(deps.db);

    expect(await deps.db.oauthRefreshToken.count({ where: { clientId } })).toBe(
      1
    );
    const reconnected = await connect(
      email,
      clientId,
      undefined,
      undefined,
      MCP_SCOPE_ONLY
    );
    expect(jwtClaims(reconnected.accessToken).azp).toBe(clientId);
  });

  test('a password reset disconnects every assistant', async () => {
    const email = await createUser();
    const connection = await connect(
      email,
      await registerClient(LOOPBACK_REDIRECT)
    );

    sentEmails.length = 0;
    await post('/request-password-reset', {
      email,
      redirectTo: `${DASHBOARD_URL}/reset-password`,
    });
    const token = new URL(sentEmails[0]?.url ?? '').searchParams.get('token');
    const reset = await post('/reset-password', {
      token,
      newPassword: PASSWORD,
    });

    expect(reset.status).toBe(200);
    expect(await consentCount(connection.userId, connection.clientId)).toBe(0);
    expect((await refresh(connection)).status).toBe(400);
  });
});

/** RFC 4648 base32, as the TOTP URI carries the secret. */
function base32Decode(encoded: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...encoded.replace(/=+$/, '')]
    .map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0'))
    .join('');
  const bytes = bits.match(/.{8}/g) ?? [];
  return String.fromCharCode(...bytes.map((byte) => Number.parseInt(byte, 2)));
}

describe('two-factor', () => {
  test('turning it on or off disconnects assistants, and no code is issued before the second factor', async () => {
    const email = await createUser();
    const clientId = await registerClient(LOOPBACK_REDIRECT);
    const connection = await connect(email, clientId);

    const enable = await post(
      '/two-factor/enable',
      { password: PASSWORD },
      { cookie: connection.cookie }
    );
    expect(enable.status).toBe(200);
    const { totpURI } = (await enable.json()) as { totpURI: string };
    const secret = base32Decode(
      new URL(totpURI).searchParams.get('secret') ?? ''
    );
    const totp = async () =>
      (await auth.api.generateTOTP({ body: { secret } })).code;
    const verify = await post(
      '/two-factor/verify-totp',
      { code: await totp() },
      { cookie: connection.cookie }
    );
    expect(verify.status).toBe(200);
    expect(await consentCount(connection.userId, clientId)).toBe(0);
    expect((await refresh(connection)).status).toBe(400);

    // Approve the client again, through the second factor.
    const redirect = 'http://127.0.0.1:54321/callback';
    const firstQuery = await signedLoginQuery(
      validAuthorizeParams(clientId, redirect, pkce().challenge)
    );
    const challenged = await post('/sign-in/email', {
      email,
      password: PASSWORD,
      oauth_query: firstQuery,
    });
    const verified = await post(
      '/two-factor/verify-totp',
      { code: await totp(), oauth_query: firstQuery },
      { cookie: cookiesOf(challenged) }
    );
    const consentPage = redirectUrl(await verified.json());
    expect(consentPage.pathname).toBe('/oauth/consent');
    await post(
      '/oauth2/consent',
      { accept: true, oauth_query: consentPage.search.slice(1) },
      { cookie: cookiesOf(verified) }
    );
    expect(await consentCount(connection.userId, clientId)).toBe(1);

    // Consent exists, so authorize would mint a code at once: not before 2FA.
    const params = validAuthorizeParams(clientId, redirect, pkce().challenge);
    const oauthQuery = await signedLoginQuery(params);
    const codesFor = () =>
      deps.db.verification.count({
        where: { value: { contains: `"state":"${params.state}"` } },
      });
    const passwordStep = await post('/sign-in/email', {
      email,
      password: PASSWORD,
      oauth_query: oauthQuery,
    });
    const body = (await passwordStep.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ twoFactorRedirect: true });
    expect(body).not.toHaveProperty('url');
    expect(await codesFor()).toBe(0);

    const secondStep = await post(
      '/two-factor/verify-totp',
      { code: await totp(), oauth_query: oauthQuery },
      { cookie: cookiesOf(passwordStep) }
    );
    const callback = redirectUrl(await secondStep.json());
    expect(callback.searchParams.get('state')).toBe(params.state);
    expect(callback.searchParams.has('code')).toBe(true);
    expect(await codesFor()).toBe(1);

    const disable = await post(
      '/two-factor/disable',
      { password: PASSWORD },
      { cookie: cookiesOf(secondStep) }
    );
    expect(disable.status).toBe(200);
    expect(await consentCount(connection.userId, clientId)).toBe(0);
  });
});
