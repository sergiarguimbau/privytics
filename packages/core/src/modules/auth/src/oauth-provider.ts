// Privytics: the OAuth authorization server MCP clients (Claude) connect
// through. Only built when API_URL is the root of its origin (`apiPublicUrl`).

import { mcp } from '@better-auth/mcp';
import { oauthProviderAuthServerMetadata } from '@better-auth/oauth-provider';
import type { OpenPanel } from '@openpanel/sdk';
import { APIError, type BetterAuthPlugin } from 'better-auth';
import {
  createAuthMiddleware,
  getOAuthState,
  getSessionFromCtx,
} from 'better-auth/api';
import { jwt } from 'better-auth/plugins';
import type { Db } from '../../../context';
import type { Logger } from '../../../logger';
import { revokeOAuthGrants } from '../../connected-apps/connected-apps.service';
import {
  MCP_RESOURCE_NAME,
  MCP_SCOPE,
  mcpResourceUrl,
  oauthRedirectKind,
} from '../auth.constants';
import {
  clientIdOf,
  signUpProvider,
  trackAssistantSignUp,
  trackConsentAnswer,
} from './oauth-tracking';

const OFFLINE_ACCESS_SCOPE = 'offline_access';
const ACCESS_TOKEN_SECONDS = 60 * 60;
const REFRESH_TOKEN_SECONDS = 30 * 24 * 60 * 60;
/** Hosted Claude refreshes for every user from Anthropic's shared addresses. */
const TOKEN_RATE_LIMIT = { window: 60, max: 600 };
const AUTHORIZE_PATH = '/oauth2/authorize';
const REGISTER_PATH = '/oauth2/register';
const TOKEN_PATH = '/oauth2/token';
const PUBLIC_CLIENT_PATH = '/oauth2/public-client';
const CONSENT_PATH = '/oauth2/consent';
const MAX_REGISTRATION_BYTES = 16 * 1024;
const MAX_REDIRECT_URIS = 5;
const MAX_CLIENT_NAME_LENGTH = 100;
const MAX_URI_LENGTH = 2048;
const SIGNATURE_PARAM = 'sig';
/**
 * The provider POSTs to a registered back-channel logout URI from the server,
 * and its private-host check does not resolve DNS. No MCP client uses it.
 */
const REFUSED_REGISTRATION_FIELDS = [
  'backchannel_logout_uri',
  'backchannel_logout_session_required',
];
/**
 * The provider advertises these but we do not serve them: introspection is not
 * in the exposed paths, the MCP does not check DPoP proofs, and registration
 * refuses a back-channel logout URI.
 */
const UNSERVED_METADATA = [
  'introspection_endpoint',
  'introspection_endpoint_auth_methods_supported',
  'introspection_endpoint_auth_signing_alg_values_supported',
  'dpop_signing_alg_values_supported',
  'backchannel_logout_supported',
  'backchannel_logout_session_supported',
];
const PUBLIC_CLIENT_AUTH_METHOD = 'none';
const LOOPBACK_RECIPIENT: ReturnType<typeof oauthRedirectKind> = 'loopback';
/**
 * VS Code and the Cursor desktop app register their web redirect pages next
 * to loopback: the pages hand the code on to the desktop app, so the set is
 * one recipient. The consent page still names the web page's host, the least
 * trusted of them.
 */
const DESKTOP_APP_REDIRECTS = new Map([
  ['https://vscode.dev/redirect', 'vscode'],
  ['https://insiders.vscode.dev/redirect', 'vscode'],
  ['https://www.cursor.com/agents/mcp/oauth/callback', 'cursor'],
]);
const DESKTOP_APP_RECIPIENTS = new Set(DESKTOP_APP_REDIRECTS.values());

/** What an MCP client calls under the auth base path; admin and client CRUD stay hidden. */
export const OAUTH_EXPOSED_PATHS = [
  AUTHORIZE_PATH,
  TOKEN_PATH,
  REGISTER_PATH,
  '/oauth2/consent',
  '/oauth2/continue',
  PUBLIC_CLIENT_PATH,
  '/oauth2/revoke',
  '/jwks',
];

interface OAuthProviderDeps {
  db: Db;
  logger: Logger;
  apiPublicUrl: string;
  dashboardUrl: string;
  /** Our own analytics; null where this deployment does not track itself. */
  selfTracking: Pick<OpenPanel, 'track'> | null;
}

/**
 * A password reset or a two-factor change can be someone taking back their
 * account, so every assistant has to be approved again.
 */
export async function revokeOAuthGrantsOnRecovery(
  { db, logger }: Pick<OAuthProviderDeps, 'db' | 'logger'>,
  userId: string,
  reason: string
): Promise<void> {
  const revoked = await revokeOAuthGrants(db, { userId });
  if (revoked > 0) {
    logger.info({ userId, revoked, reason }, 'Revoked OAuth grants');
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Registration is open, so it must not store whatever anyone sends. */
function registrationProblem(
  body: Record<string, unknown>
): string | undefined {
  if (Buffer.byteLength(JSON.stringify(body)) > MAX_REGISTRATION_BYTES) {
    return `registration metadata must be at most ${MAX_REGISTRATION_BYTES} bytes`;
  }
  const refusedField = REFUSED_REGISTRATION_FIELDS.find(
    (field) => field in body
  );
  if (refusedField) {
    return `${refusedField} is not supported`;
  }
  const { redirect_uris: redirectUris, client_name: clientName } = body;
  if (Array.isArray(redirectUris) && redirectUris.length > MAX_REDIRECT_URIS) {
    return `at most ${MAX_REDIRECT_URIS} redirect_uris are allowed`;
  }
  if (
    typeof clientName === 'string' &&
    clientName.length > MAX_CLIENT_NAME_LENGTH
  ) {
    return `client_name must be at most ${MAX_CLIENT_NAME_LENGTH} characters`;
  }
  const uris = Object.entries(body).flatMap(([key, value]) =>
    key.endsWith('_uri') || key.endsWith('_uris') ? [value].flat() : []
  );
  if (
    uris.some((uri) => typeof uri === 'string' && uri.length > MAX_URI_LENGTH)
  ) {
    return `URIs must be at most ${MAX_URI_LENGTH} characters`;
  }
  return redirectRecipientProblem(redirectUris);
}

/**
 * Consent is stored per client, not per redirect: once a user approves a
 * client, every URI it registered receives codes without asking again. So a
 * client has one recipient: Claude, ChatGPT, this machine, or a single origin.
 */
function redirectRecipientProblem(redirectUris: unknown): string | undefined {
  if (!Array.isArray(redirectUris)) {
    return undefined;
  }
  const recipients = new Set<string>();
  for (const uri of redirectUris) {
    const isAbsolute = typeof uri === 'string' && URL.canParse(uri);
    if (!isAbsolute || uri.includes('#')) {
      return 'redirect_uris must be absolute URIs without a fragment';
    }
    recipients.add(redirectRecipient(new URL(uri)));
  }
  const hasDesktopApp = [...recipients].some((recipient) =>
    DESKTOP_APP_RECIPIENTS.has(recipient)
  );
  if (hasDesktopApp) {
    recipients.delete(LOOPBACK_RECIPIENT);
  }
  return recipients.size > 1
    ? 'redirect_uris must all go to one recipient: Claude, ChatGPT, this computer, VS Code, Cursor or a single origin'
    : undefined;
}

/** Every loopback host and port is this machine; `origin` is "null" for a custom scheme. */
function redirectRecipient(url: URL): string {
  const desktopApp = DESKTOP_APP_REDIRECTS.get(`${url.origin}${url.pathname}`);
  if (desktopApp) {
    return desktopApp;
  }
  const kind = oauthRedirectKind(url);
  return kind === 'other' ? `${url.protocol}//${url.host}` : kind;
}

function redirectError(url: URL): string | null {
  return (
    url.searchParams.get('error') ??
    new URLSearchParams(url.hash.slice(1)).get('error')
  );
}

/**
 * The provider issues a refresh token only for `offline_access`, which our
 * challenge and resource metadata do not ask for. Without one the app signs in
 * again every hour, and a disconnected client keeps no row that saves it from
 * the daily purge. Registration grants every scope; a client created without
 * this one is left as asked.
 */
async function scopeWithOfflineAccess(
  db: Db,
  { scope, client_id: clientId }: Record<string, unknown>
): Promise<unknown> {
  const requested = typeof scope === 'string' ? scope.split(' ') : [];
  const isMissing =
    requested.includes(MCP_SCOPE) && !requested.includes(OFFLINE_ACCESS_SCOPE);
  if (!(isMissing && typeof clientId === 'string')) {
    return scope;
  }
  const client = await db.oauthClient.findUnique({
    where: { clientId },
    select: { scopes: true },
  });
  return client?.scopes.includes(OFFLINE_ACCESS_SCOPE)
    ? `${scope} ${OFFLINE_ACCESS_SCOPE}`
    : scope;
}

/** Who a token response was issued to, read from the access token we just signed. */
function grantOwnerOf(
  body: unknown
): { userId: string; clientId: string } | undefined {
  const token = isRecord(body) ? body.access_token : undefined;
  const [, payload] = typeof token === 'string' ? token.split('.') : [];
  if (!payload) {
    return;
  }
  const claims: unknown = JSON.parse(
    Buffer.from(payload, 'base64url').toString()
  );
  if (!isRecord(claims)) {
    return;
  }
  const { sub: userId, client_id: clientId } = claims;
  return typeof userId === 'string' && typeof clientId === 'string'
    ? { userId, clientId }
    : undefined;
}

/**
 * The authorize request a sign-in or sign-up continues: the signed query an
 * email form sends, or the one a social sign-in kept in its OAuth state.
 */
async function authorizeQueryOf(
  ctx: { body?: unknown } | null | undefined
): Promise<string | null> {
  if (isRecord(ctx?.body) && typeof ctx.body.oauth_query === 'string') {
    return ctx.body.oauth_query;
  }
  const state: unknown = await getOAuthState().catch(() => null);
  const serverContext = isRecord(state) ? state.serverContext : null;
  return isRecord(serverContext) && typeof serverContext.query === 'string'
    ? serverContext.query
    : null;
}

function isRedirectBody(value: unknown): value is { url: string } {
  return (
    isRecord(value) && value.redirect === true && typeof value.url === 'string'
  );
}

/** RFC 8414 discovery, without what the provider advertises and we do not serve. */
export async function authServerMetadata(
  auth: Parameters<typeof oauthProviderAuthServerMetadata>[0],
  request: Request
): Promise<Response> {
  const response = await oauthProviderAuthServerMetadata(auth)(request);
  const metadata = (await response.json()) as Record<string, unknown>;
  for (const key of UNSERVED_METADATA) {
    delete metadata[key];
  }
  // Revocation takes a public client's id alone, as the token endpoint does.
  const revocationMethods = metadata.revocation_endpoint_auth_methods_supported;
  if (Array.isArray(revocationMethods)) {
    metadata.revocation_endpoint_auth_methods_supported = [
      PUBLIC_CLIENT_AUTH_METHOD,
      ...revocationMethods,
    ];
  }
  return Response.json(metadata, { headers: response.headers });
}

function guardPlugin(deps: OAuthProviderDeps, resource: string) {
  const errorPage = `${deps.dashboardUrl}/oauth/error`;
  return {
    id: 'privytics-oauth-guards',
    init: () => ({
      options: {
        databaseHooks: {
          user: {
            create: {
              // A sign-up made to connect an assistant never reaches
              // onboarding, which counts the others.
              after: async (
                user: { id: string },
                ctx?: { path?: string; body?: unknown } | null
              ) => {
                const { selfTracking } = deps;
                const authorizeQuery = selfTracking
                  ? await authorizeQueryOf(ctx)
                  : null;
                if (!(selfTracking && authorizeQuery)) {
                  return;
                }
                trackAssistantSignUp(deps.db, selfTracking, {
                  userId: user.id,
                  provider: signUpProvider(ctx?.path),
                  clientId: clientIdOf(authorizeQuery),
                }).catch((err: unknown) => {
                  deps.logger.warn({ err }, 'Assistant sign-up event not sent');
                });
              },
            },
            update: {
              before: async (data, ctx) => {
                const user = ctx?.context.session?.user as
                  | { id: string; twoFactorEnabled?: boolean | null }
                  | undefined;
                const changesTwoFactor =
                  'twoFactorEnabled' in data &&
                  Boolean(data.twoFactorEnabled) !==
                    Boolean(user?.twoFactorEnabled);
                if (user && changesTwoFactor) {
                  await revokeOAuthGrantsOnRecovery(
                    deps,
                    user.id,
                    'two-factor change'
                  );
                }
              },
            },
          },
        },
      },
    }),
    hooks: {
      before: [
        {
          matcher: (ctx: { path?: string }) => ctx.path === REGISTER_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const problem = registrationProblem(
              isRecord(ctx.body) ? ctx.body : {}
            );
            if (problem) {
              throw new APIError('BAD_REQUEST', {
                error: 'invalid_client_metadata',
                error_description: problem,
              });
            }
          }),
        },
        {
          // Without `resource` the provider issues an opaque token the MCP
          // cannot verify; the MCP is the only resource, so none means it.
          matcher: (ctx: { path?: string }) => ctx.path === AUTHORIZE_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const isFormPost = ctx.method === 'POST';
            const params: Record<string, unknown> =
              (isFormPost ? ctx.body : ctx.query) ?? {};
            const filled = {
              ...params,
              resource: params.resource ?? resource,
              scope: await scopeWithOfflineAccess(deps.db, params),
            };
            return {
              context: isFormPost ? { body: filled } : { query: filled },
            };
          }),
        },
      ],
      after: [
        {
          // Only an answer the provider accepted: a failed or expired one
          // returns an error instead of a redirect.
          matcher: (ctx: { path?: string }) => ctx.path === CONSENT_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const { selfTracking } = deps;
            if (!(selfTracking && isRedirectBody(ctx.context.returned))) {
              return;
            }
            const body = isRecord(ctx.body) ? ctx.body : {};
            const session = await getSessionFromCtx(ctx);
            if (!(session && typeof body.oauth_query === 'string')) {
              return;
            }
            trackConsentAnswer(deps.db, selfTracking, {
              userId: session.user.id,
              accepted: body.accept === true,
              clientId: clientIdOf(body.oauth_query),
            }).catch((err: unknown) => {
              deps.logger.warn({ err }, 'OAuth consent event not sent');
            });
          }),
        },
        {
          // The provider never re-checks the consent, so a code redeemed or a
          // refresh token rotated after a disconnect would still be granted.
          matcher: (ctx: { path?: string }) => ctx.path === TOKEN_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const owner = grantOwnerOf(ctx.context.returned);
            if (!owner) {
              return;
            }
            const consent = await deps.db.oauthConsent.findFirst({
              where: owner,
              select: { id: true },
            });
            if (consent) {
              return;
            }
            await revokeOAuthGrants(deps.db, owner);
            throw new APIError('BAD_REQUEST', {
              error: 'invalid_grant',
              error_description: 'This connection was revoked; connect again',
            });
          }),
        },
        {
          // The provider leaves them out, and the consent page has to warn
          // about every place this client's codes can go, not only this
          // request's.
          matcher: (ctx: { path?: string }) => ctx.path === PUBLIC_CLIENT_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const returned: unknown = ctx.context.returned;
            if (!isRecord(returned) || typeof returned.client_id !== 'string') {
              return;
            }
            const client = await deps.db.oauthClient.findUnique({
              where: { clientId: returned.client_id },
              select: { redirectUris: true },
            });
            return { ...returned, redirect_uris: client?.redirectUris ?? [] };
          }),
        },
        {
          // Anyone can register a redirect, and an error goes there with no
          // user action: an open redirect. Only Claude, ChatGPT and this
          // machine receive errors. Everyone else, and the provider's own
          // error page (the dashboard login, which sends a signed-in user on
          // to the dashboard), gets ours, which never shows the description:
          // its text comes from whoever built the request.
          matcher: (ctx: { path?: string }) => ctx.path === AUTHORIZE_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const returned: unknown = ctx.context.returned;
            const location = isRedirectBody(returned)
              ? returned.url
              : ctx.context.responseHeaders?.get('location');
            if (!(location && URL.canParse(location))) {
              return;
            }
            const target = new URL(location);
            const error = redirectError(target);
            const onDashboard = location.startsWith(`${deps.dashboardUrl}/`);
            // The login and consent steps of a request that passed validation.
            const isSignedStep =
              onDashboard && target.searchParams.has(SIGNATURE_PARAM);
            const reachesClient =
              !onDashboard && oauthRedirectKind(target) !== 'other';
            if (!error || isSignedStep || reachesClient) {
              return;
            }
            const url = `${errorPage}?${new URLSearchParams({ error })}`;
            if (isRedirectBody(returned)) {
              return { redirect: true, url };
            }
            throw ctx.redirect(url);
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;
}

export function oauthProviderPlugins(deps: OAuthProviderDeps) {
  const { apiPublicUrl, dashboardUrl } = deps;
  const resource = mcpResourceUrl(apiPublicUrl);
  const scopes = [MCP_SCOPE, OFFLINE_ACCESS_SCOPE];
  return [
    // A JWT on every `/get-session` would also make a broken `jwks` row a 500
    // on every dashboard request.
    jwt({ disableSettingJwtHeader: true, jwt: { issuer: apiPublicUrl } }),
    mcp({
      resource,
      loginPage: `${dashboardUrl}/login`,
      consentPage: `${dashboardUrl}/oauth/consent`,
      scopes,
      // Explicit scopes: Prisma cannot store the default `null` in a list and
      // reads one back as `[]`, which allows no scope at all.
      resources: [
        {
          identifier: resource,
          name: MCP_RESOURCE_NAME,
          allowedScopes: scopes,
        },
      ],
      grantTypes: ['authorization_code', 'refresh_token'],
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      // Claude Code registers a loopback redirect, which only a native client may.
      clientRegistrationDefaultApplicationType: 'infer',
      accessTokenExpiresIn: ACCESS_TOKEN_SECONDS,
      refreshTokenExpiresIn: REFRESH_TOKEN_SECONDS,
      // Registration keeps the provider's 5 a minute per address.
      rateLimit: { token: TOKEN_RATE_LIMIT },
    }),
    guardPlugin(deps, resource),
  ];
}
