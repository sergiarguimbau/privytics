import { createHash } from 'node:crypto';
import { getCache } from '@openpanel/redis';
import type { ServiceDeps, Services } from '../../../services';
import { bearerToken } from '../../../shared/bearer-token';
import { verifyClientSecret } from '../../../shared/client-secret';

interface McpAuthScope {
  /**
   * Fixed project ID for read clients.
   * null for root clients — they can query any project in their organization.
   * Privytics: for a user, the project the call names, already checked; null
   * when it names none.
   */
  projectId: string | null;
  /** Privytics: for a user, the project's organization; '' without a project. */
  organizationId: string;
  /** Privytics: root clients write; a user writes where their role allows it. */
  canWrite: boolean;
}

export type McpAuthContext =
  | (McpAuthScope & { clientType: 'read' | 'root' })
  // Privytics: an OAuth access token, which belongs to a user, not a project.
  | (McpAuthScope & { clientType: 'user'; userId: string });

/** Privytics: where the request carried its token. */
export interface PresentedToken {
  value: string;
  inQuery: boolean;
}

/**
 * Privytics: `?token=` is deprecated and only accepted for the old token
 * format. Set to false when the grace period ends; the query is then ignored.
 * Ending it also means dropping the query read in `mcpTokenClientId`
 * (`http/rate-limit.ts`, which cannot import this) and the `?token=` URLs in
 * `packages/seed/src/manifest.ts` and `hub.config.ts`.
 */
export const QUERY_TOKEN_GRACE_PERIOD = true;
/**
 * Every client seen with `?token=`, kept until the grace period ends. Logs
 * rotate and deploys delete them, so this set is the list of clients to
 * rotate and whose admins to tell.
 */
export const QUERY_TOKEN_CLIENTS_KEY = 'mcp:query-token-clients';

export class McpAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'McpAuthError';
  }
}

/**
 * Authenticate an MCP token.
 *
 * Token format: base64(clientId:clientSecret)
 * Accepted via Authorization: Bearer header, or ?token= during its grace period.
 *
 * - write-only clients are rejected (no read access)
 * - read clients get a fixed projectId
 * - root clients get null projectId + organizationId (multi-project access)
 */
export async function authenticateToken(
  deps: ServiceDeps,
  services: Services,
  token: string | undefined,
  { inQuery = false }: { inQuery?: boolean } = {}
): Promise<McpAuthContext> {
  const logger = deps.logger;
  if (!token) {
    throw new McpAuthError('Missing authentication token');
  }

  let decoded: string;
  try {
    decoded = Buffer.from(token, 'base64').toString('utf-8');
  } catch {
    throw new McpAuthError('Invalid token encoding');
  }

  const colonIndex = decoded.indexOf(':');
  if (colonIndex === -1) {
    logger.warn(
      { decodedLength: decoded.length },
      'MCP auth: token has no colon separator'
    );
    throw new McpAuthError(
      'Invalid token format — expected base64(clientId:clientSecret)'
    );
  }

  const clientId = decoded.slice(0, colonIndex);
  const clientSecret = decoded.slice(colonIndex + 1);

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
      clientId
    )
  ) {
    // Unvalidated, it can be a whole secret pasted without its client id.
    logger.warn(
      { clientIdLength: clientId.length },
      'MCP auth: invalid client ID format'
    );
    throw new McpAuthError('Invalid client ID format');
  }

  if (!clientSecret) {
    throw new McpAuthError('Client secret is required');
  }

  const client = await services.client.getClientByIdCached(clientId);
  if (!client) {
    logger.warn({ clientId }, 'MCP auth: client not found');
    throw new McpAuthError('Invalid credentials');
  }

  logger.debug(
    { clientId, type: client.type, hasSecret: !!client.secret },
    'MCP auth: client found'
  );

  if (!client.secret) {
    throw new McpAuthError(
      'This client has no secret — only clients with a secret can use MCP'
    );
  }

  if (client.type === 'write') {
    logger.warn({ clientId }, 'MCP auth: write-only client rejected');
    throw new McpAuthError(
      'Write-only clients cannot use MCP — use a read or root client'
    );
  }

  const secretHash = createHash('sha256')
    .update(clientSecret)
    .digest('hex')
    .slice(0, 16);
  const cacheKey = `mcp:auth:${clientId}:${secretHash}`;
  const isVerified = await getCache(
    cacheKey,
    60 * 5,
    async () => await verifyClientSecret(clientSecret, client.secret!),
    true
  );

  logger.debug(
    { clientId, isVerified },
    'MCP auth: password verification result'
  );

  if (!isVerified) {
    logger.warn({ clientId }, 'MCP auth: invalid secret');
    throw new McpAuthError('Invalid credentials');
  }

  if (inQuery) {
    logger.warn({ clientId }, 'MCP token in URL (deprecated)');
    deps.redis.sadd(QUERY_TOKEN_CLIENTS_KEY, clientId).catch(() => {
      logger.warn({ clientId }, 'MCP auth: could not record a URL token use');
    });
  }

  const isRoot = client.type === 'root';

  return {
    projectId: isRoot ? null : (client.projectId ?? null),
    organizationId: client.organizationId,
    clientType: isRoot ? 'root' : 'read',
    canWrite: isRoot,
  };
}

/**
 * Extract the MCP token from a request.
 * Checks the Authorization: Bearer header first, then ?token= while its grace
 * period lasts.
 */
export function extractToken(
  query: Record<string, unknown>,
  authHeader: string | undefined,
  queryTokenGracePeriod = QUERY_TOKEN_GRACE_PERIOD
): PresentedToken | undefined {
  const value = bearerToken(authHeader);
  if (value) {
    return { value, inQuery: false };
  }
  const queryToken = query.token;
  if (queryTokenGracePeriod && typeof queryToken === 'string' && queryToken) {
    return { value: queryToken, inQuery: true };
  }
  return undefined;
}
