// Privytics: what a user has granted MCP clients (consents and refresh tokens),
// and the dynamically registered clients nobody finished connecting.

import type { Db } from '../../context';

/** Long enough for any sign-up inside an authorization flow to finish. */
const ABANDONED_CLIENT_AGE_MS = 24 * 60 * 60 * 1000;

interface GrantOwner {
  userId: string;
  /** Omitted: every client the user approved. */
  clientId?: string;
}

/**
 * Ends what one user granted, never another user's grant on a shared client.
 * Access tokens are unstored JWTs; the MCP refuses them once the consent is
 * gone. Returns how many consents were withdrawn.
 */
export async function revokeOAuthGrants(
  db: Db,
  { userId, clientId }: GrantOwner
): Promise<number> {
  const [consents] = await db.$transaction([
    db.oauthConsent.deleteMany({ where: { userId, clientId } }),
    db.oauthRefreshToken.updateMany({
      where: { userId, clientId, revoked: null },
      data: { revoked: new Date() },
    }),
  ]);
  return consents.count;
}

/**
 * Dynamic registration creates a client per connection attempt. One nobody
 * owns and nobody approved within a day is never going to be used. A client
 * registered by a signed-in user, or created for a partner with an owner or a
 * reference, is kept.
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
    },
  });
  return count;
}
