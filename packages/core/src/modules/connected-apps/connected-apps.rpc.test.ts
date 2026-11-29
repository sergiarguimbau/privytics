import { expect, mock, test } from 'bun:test';
import { stubHttpCtx, TEST_SESSION } from '../../../test/rpc-fixtures';
import { makeTrpcContext } from '../../rpc/base';
import type { Services } from '../../services';
import type { CookieOptions } from '../../shared/cookie';
import { connectedAppsRouter } from './connected-apps.rpc';

const COOKIE_OPTIONS: CookieOptions = {
  domain: '.openpanel.dev',
  secure: true,
  sameSite: 'lax',
  httpOnly: true,
  path: '/',
};
const EMPTY_SESSION = { session: null, user: null, userId: null };

async function caller(session: unknown, services?: Services) {
  const { ctx } = stubHttpCtx({ services }, session);
  const trpcCtx = await makeTrpcContext(ctx, new Headers(), {
    cookieOptions: COOKIE_OPTIONS,
  });
  return connectedAppsRouter.createCaller(trpcCtx);
}

test('an anonymous caller can neither list nor revoke', async () => {
  const anon = await caller(EMPTY_SESSION);
  await expect(anon.list()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  await expect(anon.revoke({ clientId: 'client' })).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
  });
});

test("both procedures act on the session's user only", async () => {
  const list = mock(() => Promise.resolve([]));
  const revoke = mock(() => Promise.resolve(1));
  const signedIn = await caller(TEST_SESSION, {
    connectedApps: { list, revoke },
  } as unknown as Services);

  await signedIn.list();
  await signedIn.revoke({ clientId: 'client' });

  expect(list).toHaveBeenCalledWith(TEST_SESSION.userId);
  expect(revoke).toHaveBeenCalledWith(TEST_SESSION.userId, 'client');
});
