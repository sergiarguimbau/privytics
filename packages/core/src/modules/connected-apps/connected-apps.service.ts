// Privytics: what a user has granted MCP clients (consents and refresh tokens),
// and the dynamically registered clients nobody finished connecting.

import type { Db } from '../../context';
import type { ServiceDeps, Services } from '../../services';

/** Long enough for any sign-up inside an authorization flow to finish. */
const ABANDONED_CLIENT_AGE_MS = 24 * 60 * 60 * 1000;

export interface ConnectedApp {
  clientId: string;
  /** Whatever the app registered itself as; nobody checked it. */
  name: string | null;
  redirectUris: string[];
  connectedAt: Date;
  /** The latest refresh token issued; access tokens are not stored. */
  lastRefreshAt: Date | null;
}

interface GrantOwner {
  userId: string;
  /** Omitted: every client the user approved. */
  clientId?: string;
}

/**
 * Ends what one user granted, never another user's grant on a shared client.
 * Access tokens are unstored JWTs; the MCP refuses them once the consent is
 * gone. Returns how many consents were withdrawn.
 *
 * The refresh tokens are expired, not marked revoked. Shown a revoked token,
 * /oauth2/token and /oauth2/revoke delete every token the user holds for the
 * client, and those rows are what keeps an approved client from
 * `purgeAbandonedOAuthClients`. /oauth2/token refuses an expired token before
 * it looks; /oauth2/revoke marks it revoked and keeps the row.
 *
 * ponytail: /oauth2/token never re-checks the consent, so a refresh rotated
 * mid-transaction, or a code exchanged after this (up to 10 minutes), leaves a
 * live refresh token. It is useless until the same user consents to the same
 * client again, then works. Upgrade path: a before-hook on /oauth2/token that
 * refuses both grants without an oauth_consents row.
 */
export async function revokeOAuthGrants(
  db: Db,
  { userId, clientId }: GrantOwner
): Promise<number> {
  const now = new Date();
  const [consents] = await db.$transaction([
    db.oauthConsent.deleteMany({ where: { userId, clientId } }),
    db.oauthRefreshToken.updateMany({
      where: { userId, clientId, expiresAt: { gt: now } },
      data: { expiresAt: now },
    }),
  ]);
  return consents.count;
}

/**
 * Dynamic registration creates a client per connection attempt. One nobody
 * owns and nobody ever approved within a day is never going to be used. An
 * approved one is kept after a disconnect, because apps that cache their client
 * id reconnect with it; its refresh-token rows outlive the consent (authorize
 * asks for one, see `scopeWithOfflineAccess`). A client registered by a
 * signed-in user, or created for a partner with an owner or a reference, is
 * kept.
 *
 * ponytail: the provider still deletes a user's rows for a client when shown a
 * revoked token: a refresh token replayed after rotation, or a revoked one sent
 * to /oauth2/revoke.
 * If that user then disconnects before the app authorizes again, the client is
 * purged and an app that cached its id gets invalid_client until it registers
 * again. Upgrade path: mark the client when a consent is stored and keep
 * marked clients.
 */
export async function purgeAbandonedOAuthClients(
  db: Db,
  now = new Date()
): Promise<number> {
  const { count } = await db.oauthClient.deleteMany({
    where: {
      userId: null,
      referenceId: null,
      createdAt: { lt: new Date(now.getTime() - ABANDONED_CLIENT_AGE_MS) },
      consents: { none: {} },
      refreshTokens: { none: {} },
    },
  });
  return count;
}

/**
 * Rotation keeps the token it replaced, one row per refresh. Once expired the
 * token endpoint refuses it before its replay check, so the row is dead weight.
 * The newest token of a chain is never superseded and stays.
 */
export async function purgeSupersededRefreshTokens(
  db: Db,
  now = new Date()
): Promise<number> {
  const { count } = await db.oauthRefreshToken.deleteMany({
    where: { rotatedAt: { not: null }, expiresAt: { lt: now } },
  });
  return count;
}

export function createConnectedAppsService(
  deps: ServiceDeps,
  _services: () => Services
) {
  async function list(userId: string): Promise<ConnectedApp[]> {
    const [consents, refreshes] = await Promise.all([
      deps.db.oauthConsent.findMany({
        where: { userId },
        select: {
          clientId: true,
          createdAt: true,
          client: { select: { name: true, redirectUris: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      deps.db.oauthRefreshToken.groupBy({
        by: ['clientId'],
        where: { userId },
        _max: { createdAt: true },
      }),
    ]);
    const lastRefresh = new Map(
      refreshes.map(({ clientId, _max }) => [clientId, _max.createdAt])
    );
    return consents.map(({ clientId, createdAt, client }) => {
      const latestRefresh = lastRefresh.get(clientId);
      // An older token belongs to a connection the user already ended.
      const isThisConnection =
        latestRefresh != null && latestRefresh >= createdAt;
      return {
        clientId,
        name: client.name,
        redirectUris: client.redirectUris,
        connectedAt: createdAt,
        lastRefreshAt: isThisConnection ? latestRefresh : null,
      };
    });
  }

  async function revoke(userId: string, clientId: string): Promise<number> {
    const revoked = await revokeOAuthGrants(deps.db, { userId, clientId });
    deps.logger.info(
      { userId, clientId, revoked },
      'Disconnected OAuth client'
    );
    return revoked;
  }

  return { list, revoke };
}
