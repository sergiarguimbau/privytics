// Privytics: the MCP as an OAuth resource server. An access token belongs to a
// user; every call is authorized against the project it names, so the
// organization always comes from a project the user can open.

import { verifyJwsAccessToken } from 'better-auth/oauth2';
import type { ServiceDeps, Services } from '../../../services';
import {
  canWriteProject,
  getProjectAccess,
} from '../../../shared/access-lookups';
import { MCP_SCOPE, mcpResourceUrl } from '../../auth/auth.constants';
import { authenticateToken, type McpAuthContext, McpAuthError } from './auth';
import { scopeToSample } from './sample-project';
import { TOOL_ANNOTATIONS } from './tool-annotations';
import { listUserAccess } from './user-projects';

/** RFC 9728: clients look under the root and under the resource's path. */
export const PROTECTED_RESOURCE_PATH = '/.well-known/oauth-protected-resource';

/** Without a stable key the key set is read from Postgres on every call. */
const JWKS_CACHE_KEY = {};
const ACCESS_TOKEN_ALGORITHMS = ['EdDSA'];
/** RFC 9068: tells an access token from any other JWT signed with our keys. */
const ACCESS_TOKEN_TYPE = 'at+jwt';
/** jose's codes for a key set it could not load: our failure, not the token's. */
const KEY_SET_FAILURES = new Set([
  'ERR_JWKS_TIMEOUT',
  'ERR_JWKS_INVALID',
  'ERR_JWKS_MULTIPLE_MATCHING_KEYS',
]);
const INVALID_ACCESS_TOKEN = 'Invalid or expired access token';

/** Tools a user may call without naming a project. Everything else needs one. */
const TOOLS_WITHOUT_PROJECT: ReadonlySet<string> = new Set([
  'get_account',
  'list_projects',
  'create_project',
]);
const NO_PROJECT_ACCESS = 'Project not found or you do not have access to it.';
const PROJECT_REQUIRED =
  'projectId is required. list_projects returns the projects you can access.';
const NO_PROJECT_YET =
  'You cannot open any project yet. list_projects returns your workspaces, your role in each and whether you can add a project; otherwise an owner or admin has to give you access.';
/** Past this, list_projects is the better answer. */
const MAX_PROJECTS_IN_ERROR = 20;

type UserContext = Extract<McpAuthContext, { clientType: 'user' }>;

/** RFC 6750 §3: `error` only when the request carried a token. */
export function bearerChallenge(
  apiPublicUrl: string | undefined,
  tokenPresented: boolean
): string {
  const params = [
    apiPublicUrl &&
      `resource_metadata="${apiPublicUrl}${PROTECTED_RESOURCE_PATH}/mcp"`,
    `scope="${MCP_SCOPE}"`,
    tokenPresented && 'error="invalid_token"',
  ].filter(Boolean);
  return `Bearer ${params.join(', ')}`;
}

/**
 * An OAuth access token from the header, or an old client token. A user's
 * context names no project yet: see `scopeToProject`.
 */
export async function authenticateMcpToken(
  deps: ServiceDeps,
  services: Services,
  token: string | undefined
): Promise<McpAuthContext> {
  if (!token) {
    throw new McpAuthError('Missing authentication token');
  }
  // `base64(clientId:secret)` never contains a dot, so a dotted token is an
  // access token or nothing, as the rate limiter assumes.
  if (!token.includes('.')) {
    return authenticateToken(deps, services, token);
  }
  return authenticateAccessToken(deps, token);
}

function isTokenRejection(err: unknown): boolean {
  // jose reports a malformed token as a TypeError.
  if (err instanceof TypeError) {
    return true;
  }
  const code = (err as { code?: unknown } | null)?.code;
  return (
    typeof code === 'string' &&
    code.startsWith('ERR_J') &&
    !KEY_SET_FAILURES.has(code)
  );
}

async function verifiedClaims(deps: ServiceDeps, token: string) {
  const { apiPublicUrl } = deps.config;
  const auth = deps.auth;
  if (!(apiPublicUrl && auth)) {
    throw new McpAuthError('This server does not accept OAuth access tokens');
  }
  const audience = mcpResourceUrl(apiPublicUrl);
  try {
    const claims = await verifyJwsAccessToken(token, {
      jwksFetch: () => auth.api.getJwks(),
      jwksCacheKey: JWKS_CACHE_KEY,
      verifyOptions: {
        issuer: apiPublicUrl,
        audience,
        algorithms: ACCESS_TOKEN_ALGORITHMS,
        typ: ACCESS_TOKEN_TYPE,
        requiredClaims: ['exp', 'sub', 'iat'],
      },
    });
    return { claims, audience };
  } catch (err) {
    if (!isTokenRejection(err)) {
      throw err;
    }
    const { code, claim } = err as { code?: unknown; claim?: unknown };
    deps.logger.warn({ code, claim }, 'MCP access token rejected');
    throw new McpAuthError(INVALID_ACCESS_TOKEN);
  }
}

async function authenticateAccessToken(
  deps: ServiceDeps,
  token: string
): Promise<UserContext> {
  const { claims, audience } = await verifiedClaims(deps, token);
  // `verifyJwsAccessToken` copies `azp` into `client_id`.
  const { sub: userId, client_id: clientId, iat, scope } = claims;
  const hasScope =
    typeof scope === 'string' && scope.split(' ').includes(MCP_SCOPE);
  // A token bound to a DPoP key needs a proof this server does not check.
  const isSenderConstrained = claims.cnf !== undefined;
  const isValid =
    typeof userId === 'string' &&
    typeof clientId === 'string' &&
    typeof iat === 'number' &&
    claims.aud === audience &&
    hasScope &&
    !isSenderConstrained;
  if (!isValid) {
    throw new McpAuthError(INVALID_ACCESS_TOKEN);
  }

  // A consent created after the token was issued is a later connection: a
  // token from before a revocation stays revoked when the user reconnects.
  const consent = await deps.db.oauthConsent.findFirst({
    where: {
      userId,
      clientId,
      createdAt: { lt: new Date((iat + 1) * 1000) },
      user: { deletedAt: null },
    },
    select: { id: true },
  });
  if (!consent) {
    throw new McpAuthError('This connection was revoked; connect again');
  }

  return {
    clientType: 'user',
    userId,
    oauthClientId: clientId,
    organizationId: '',
    projectId: null,
    canWrite: false,
  };
}

function toolCall(params: unknown): { name: unknown; projectId: unknown } {
  const { name, arguments: args } = (params ?? {}) as {
    name?: unknown;
    arguments?: { projectId?: unknown } | null;
  };
  return { name, projectId: args?.projectId };
}

function isKnownTool(name: unknown): name is string {
  return typeof name === 'string' && Object.hasOwn(TOOL_ANNOTATIONS, name);
}

/** Names the choices, so the assistant can repeat the call at once. */
function whichProject(projects: { id: string; name: string }[]): string {
  if (projects.length === 0) {
    return NO_PROJECT_YET;
  }
  if (projects.length > MAX_PROJECTS_IN_ERROR) {
    return PROJECT_REQUIRED;
  }
  const listed = projects.map(({ id, name }) => `${id} (${name})`).join(', ');
  return `projectId is required, because you can open ${projects.length} projects: ${listed}.`;
}

/**
 * Narrows a user's context to the project a `tools/call` names, or answers
 * the text of the tool error to return instead. Fails closed: a call naming
 * no project runs only if its tool needs none or the user has a single one.
 */
export async function scopeToProject(
  deps: ServiceDeps,
  context: UserContext,
  params: unknown
): Promise<McpAuthContext | string> {
  const call = toolCall(params);
  const { name } = call;
  // These tools take no projectId, so a stray one must not make them fail.
  if (typeof name === 'string' && TOOLS_WITHOUT_PROJECT.has(name)) {
    return context;
  }
  let { projectId } = call;
  if (projectId === undefined && isKnownTool(name)) {
    const { projects } = await listUserAccess(deps.db, context.userId);
    const [only] = projects;
    if (!only || projects.length > 1) {
      return whichProject(projects);
    }
    projectId = only.id;
  }
  if (typeof projectId !== 'string') {
    return isKnownTool(name)
      ? PROJECT_REQUIRED
      : `Unknown tool: ${String(name)}`;
  }
  if (projectId === deps.config.sampleProject?.id) {
    return (await scopeToSample(deps, context, name)) ?? NO_PROJECT_ACCESS;
  }

  const project = await deps.db.project.findFirst({
    where: { id: projectId, deleteAt: null },
    select: { organizationId: true },
  });
  const access = project
    ? await getProjectAccess({ userId: context.userId, projectId })
    : null;
  if (!(project && access)) {
    return NO_PROJECT_ACCESS;
  }
  return {
    ...context,
    organizationId: project.organizationId,
    projectId,
    canWrite: canWriteProject(access),
  };
}
