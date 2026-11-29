import { afterAll, beforeAll, expect, test } from 'bun:test';
import { testServiceDeps, testServices } from '../../../test/service-deps';
import type { ServiceDeps } from '../../services';

const PREFIX = 'connected-apps-test';
const USER_ID = `${PREFIX}-user`;
const OTHER_USER_ID = `${PREFIX}-other-user`;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Creating and migrating the test databases on a fresh runner. */
const BOOTSTRAP_TIMEOUT_MS = 30_000;

let deps: ServiceDeps;
let purgeAbandonedOAuthClients: typeof import('./connected-apps.service').purgeAbandonedOAuthClients;
let purgeSupersededRefreshTokens: typeof import('./connected-apps.service').purgeSupersededRefreshTokens;
let connectedApps: ReturnType<
  typeof import('./connected-apps.service').createConnectedAppsService
>;

async function cleanUp() {
  await deps.db.oauthClient.deleteMany({
    where: { clientId: { startsWith: PREFIX } },
  });
  await deps.db.user.deleteMany({
    where: { id: { in: [USER_ID, OTHER_USER_ID] } },
  });
}

function createClient(
  name: string,
  { ageMs, ...owner }: { ageMs: number; userId?: string; referenceId?: string }
) {
  return deps.db.oauthClient.create({
    data: {
      id: `${PREFIX}-${name}`,
      clientId: `${PREFIX}-${name}`,
      createdAt: new Date(Date.now() - ageMs),
      redirectUris: ['http://127.0.0.1/callback'],
      ...owner,
    },
  });
}

beforeAll(async () => {
  const { bootstrapTestDatabases } = await import(
    '../../../../../test/bootstrap-databases'
  );
  await bootstrapTestDatabases();
  const service = await import('./connected-apps.service');
  purgeAbandonedOAuthClients = service.purgeAbandonedOAuthClients;
  purgeSupersededRefreshTokens = service.purgeSupersededRefreshTokens;
  deps = await testServiceDeps();
  connectedApps = service.createConnectedAppsService(deps, testServices());
  await cleanUp();
  await deps.db.user.createMany({
    data: [USER_ID, OTHER_USER_ID].map((id) => ({
      id,
      email: `${id}@openpanel.test`,
      name: 'Ada',
    })),
  });
}, BOOTSTRAP_TIMEOUT_MS);

afterAll(cleanUp);

test('only clients nobody owns or approved for a day are purged', async () => {
  const old = 2 * DAY_MS;
  await createClient('abandoned', { ageMs: old });
  await createClient('fresh', { ageMs: 60_000 });
  await createClient('owned', { ageMs: old, userId: USER_ID });
  await createClient('partner', { ageMs: old, referenceId: 'anthropic' });
  await createClient('approved', { ageMs: old });
  await deps.db.oauthConsent.create({
    data: {
      id: `${PREFIX}-consent`,
      clientId: `${PREFIX}-approved`,
      userId: USER_ID,
      scopes: ['privytics'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  });

  expect(await purgeAbandonedOAuthClients(deps.db)).toBeGreaterThanOrEqual(1);

  const left = await deps.db.oauthClient.findMany({
    where: { clientId: { startsWith: PREFIX } },
    select: { clientId: true },
    orderBy: { clientId: 'asc' },
  });
  expect(left.map(({ clientId }) => clientId.slice(PREFIX.length + 1))).toEqual(
    ['approved', 'fresh', 'owned', 'partner']
  );
});

function grant(userId: string, clientId: string, createdAt = new Date()) {
  return deps.db.oauthConsent.create({
    data: {
      id: `${PREFIX}-consent-${userId}-${clientId}`,
      clientId,
      userId,
      scopes: ['privytics'],
      createdAt,
      updatedAt: createdAt,
    },
  });
}

function issueRefreshToken(
  userId: string,
  clientId: string,
  createdAt: Date,
  rotation: { expiresAt?: Date; rotatedAt?: Date } = {}
) {
  return deps.db.oauthRefreshToken.create({
    data: {
      id: `${PREFIX}-token-${userId}-${clientId}-${createdAt.getTime()}`,
      token: `${PREFIX}-token-${userId}-${clientId}-${createdAt.getTime()}`,
      clientId,
      userId,
      scopes: ['privytics'],
      createdAt,
      expiresAt: new Date(createdAt.getTime() + DAY_MS),
      ...rotation,
      revoked: rotation.rotatedAt,
    },
  });
}

async function grantState(userId: string, clientId: string) {
  const [consents, liveTokens] = await Promise.all([
    deps.db.oauthConsent.count({ where: { userId, clientId } }),
    deps.db.oauthRefreshToken.count({
      where: { userId, clientId, revoked: null, expiresAt: { gt: new Date() } },
    }),
  ]);
  return { consents, liveTokens };
}

test("list shows the user's own grants with their latest refresh", async () => {
  const claude = await createClient('list-claude', { ageMs: 0 });
  const laptop = await createClient('list-laptop', { ageMs: 0 });
  const connectedAt = new Date(Date.now() - DAY_MS);
  const refreshedAt = new Date(Date.now() - 60_000);
  await grant(USER_ID, claude.clientId, connectedAt);
  await grant(USER_ID, laptop.clientId);
  await issueRefreshToken(USER_ID, claude.clientId, connectedAt);
  await issueRefreshToken(USER_ID, claude.clientId, refreshedAt);
  await grant(OTHER_USER_ID, claude.clientId);
  await issueRefreshToken(OTHER_USER_ID, claude.clientId, new Date());

  const apps = await connectedApps.list(USER_ID);
  const mine = apps.filter(({ clientId }) => clientId.includes('-list-'));

  expect(mine.map(({ clientId }) => clientId)).toEqual([
    laptop.clientId,
    claude.clientId,
  ]);
  expect(mine[1]).toEqual({
    clientId: claude.clientId,
    name: null,
    redirectUris: ['http://127.0.0.1/callback'],
    connectedAt,
    lastRefreshAt: refreshedAt,
  });
  expect(mine[0]?.lastRefreshAt).toBeNull();
});

test('list ignores refreshes from a connection the user ended', async () => {
  const reconnected = await createClient('reconnected', { ageMs: 0 });
  await issueRefreshToken(
    USER_ID,
    reconnected.clientId,
    new Date(Date.now() - 3 * DAY_MS)
  );
  await grant(USER_ID, reconnected.clientId);

  const apps = await connectedApps.list(USER_ID);

  expect(
    apps.find(({ clientId }) => clientId === reconnected.clientId)
      ?.lastRefreshAt
  ).toBeNull();
});

test("list never shows another user's grant on a shared client", async () => {
  const shared = await createClient('list-only-other', { ageMs: 0 });
  await grant(OTHER_USER_ID, shared.clientId);

  const apps = await connectedApps.list(USER_ID);

  expect(apps.map(({ clientId }) => clientId)).not.toContain(shared.clientId);
});

test('one user revoking a shared client leaves the other user connected', async () => {
  const shared = await createClient('revoke-shared', { ageMs: 0 });
  const kept = await createClient('revoke-kept', { ageMs: 0 });
  for (const userId of [USER_ID, OTHER_USER_ID]) {
    await grant(userId, shared.clientId);
    await issueRefreshToken(userId, shared.clientId, new Date());
  }
  await grant(USER_ID, kept.clientId);
  await issueRefreshToken(USER_ID, kept.clientId, new Date());

  expect(await connectedApps.revoke(USER_ID, shared.clientId)).toBe(1);

  expect(await grantState(USER_ID, shared.clientId)).toEqual({
    consents: 0,
    liveTokens: 0,
  });
  expect(await grantState(OTHER_USER_ID, shared.clientId)).toEqual({
    consents: 1,
    liveTokens: 1,
  });
  expect(await grantState(USER_ID, kept.clientId)).toEqual({
    consents: 1,
    liveTokens: 1,
  });
  const apps = await connectedApps.list(USER_ID);
  expect(apps.map(({ clientId }) => clientId)).not.toContain(shared.clientId);
});

test('a client approved and then disconnected is not purged', async () => {
  const disconnected = await createClient('disconnected', {
    ageMs: 2 * DAY_MS,
  });
  await grant(USER_ID, disconnected.clientId);
  await issueRefreshToken(USER_ID, disconnected.clientId, new Date());
  await connectedApps.revoke(USER_ID, disconnected.clientId);

  await purgeAbandonedOAuthClients(deps.db);

  expect(
    await deps.db.oauthClient.count({
      where: { clientId: disconnected.clientId },
    })
  ).toBe(1);
});

test('superseded refresh tokens are deleted once expired, the newest never', async () => {
  const client = await createClient('rotated', { ageMs: 0 });
  const now = Date.now();
  const expiredSuperseded = await issueRefreshToken(
    USER_ID,
    client.clientId,
    new Date(now - 40 * DAY_MS),
    {
      expiresAt: new Date(now - 10 * DAY_MS),
      rotatedAt: new Date(now - 39 * DAY_MS),
    }
  );
  await deps.db.oauthAccessToken.create({
    data: {
      id: `${PREFIX}-access`,
      token: `${PREFIX}-access`,
      clientId: client.clientId,
      refreshId: expiredSuperseded.id,
      createdAt: new Date(now - 40 * DAY_MS),
      expiresAt: new Date(now - 40 * DAY_MS),
    },
  });
  const liveSuperseded = await issueRefreshToken(
    USER_ID,
    client.clientId,
    new Date(now - DAY_MS),
    { expiresAt: new Date(now + DAY_MS), rotatedAt: new Date(now - 60_000) }
  );
  const expiredNewest = await issueRefreshToken(
    USER_ID,
    client.clientId,
    new Date(now - 39 * DAY_MS),
    { expiresAt: new Date(now - 9 * DAY_MS) }
  );

  expect(await purgeSupersededRefreshTokens(deps.db)).toBeGreaterThanOrEqual(1);

  const left = await deps.db.oauthRefreshToken.findMany({
    where: { clientId: client.clientId },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  expect(left.map(({ id }) => id)).toEqual([
    expiredNewest.id,
    liveSuperseded.id,
  ]);
  expect(
    await deps.db.oauthAccessToken.count({ where: { id: `${PREFIX}-access` } })
  ).toBe(0);
});
