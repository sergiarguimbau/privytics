import { afterAll, beforeAll, expect, test } from 'bun:test';
import { testServiceDeps } from '../../../test/service-deps';
import type { ServiceDeps } from '../../services';

const PREFIX = 'connected-apps-test';
const USER_ID = `${PREFIX}-user`;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Creating and migrating the test databases on a fresh runner. */
const BOOTSTRAP_TIMEOUT_MS = 30_000;

let deps: ServiceDeps;
let purgeAbandonedOAuthClients: typeof import('./connected-apps.service').purgeAbandonedOAuthClients;

async function cleanUp() {
  await deps.db.oauthClient.deleteMany({
    where: { clientId: { startsWith: PREFIX } },
  });
  await deps.db.user.deleteMany({ where: { id: USER_ID } });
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
  ({ purgeAbandonedOAuthClients } = await import('./connected-apps.service'));
  deps = await testServiceDeps();
  await cleanUp();
  await deps.db.user.create({
    data: { id: USER_ID, email: `${USER_ID}@openpanel.test`, name: 'Ada' },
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
