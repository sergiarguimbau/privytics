import { expect, mock, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { testCoreConfig } from '../../../test/config-fixture';
import { stubAppDeps } from '../../../test/http-fixtures';
import type { AppDeps } from '../../context';
import { hashClientSecret } from '../../shared/client-secret';
import { mcpRoutes } from './mcp.routes';

const API_URL = 'https://api.privytics.test';
const CLIENT_SECRET = 'sec_mcp-routes-test';

function get(path: string, apiPublicUrl: string | undefined) {
  const { deps } = stubAppDeps();
  return mcpRoutes({
    ...deps,
    config: testCoreConfig({ apiPublicUrl }),
  }).handle(new Request(`${API_URL}${path}`));
}

test('protected resource metadata names the MCP URL and its one scope, at both paths', async () => {
  for (const path of [
    '/.well-known/oauth-protected-resource',
    '/.well-known/oauth-protected-resource/mcp',
  ]) {
    const response = await get(path, API_URL);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=300');
    expect(await response.json()).toEqual({
      resource: `${API_URL}/mcp`,
      authorization_servers: [API_URL],
      scopes_supported: ['privytics'],
      bearer_methods_supported: ['header'],
      resource_name: 'Privytics',
      resource_documentation: 'https://privytics.com/docs/claude',
    });
  }
});

test('without OAuth there is no protected resource metadata', async () => {
  const response = await get(
    '/.well-known/oauth-protected-resource/mcp',
    undefined
  );
  expect(response.status).toBe(404);
});

test('a POST without a token gets the 401 challenge as a header', async () => {
  const { deps } = stubAppDeps();
  const response = await mcpRoutes({
    ...deps,
    config: testCoreConfig({ apiPublicUrl: API_URL }),
  }).handle(
    new Request(`${API_URL}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }),
    })
  );
  expect(response.status).toBe(401);
  expect(response.headers.get('www-authenticate')).toBe(
    `Bearer resource_metadata="${API_URL}/.well-known/oauth-protected-resource/mcp", scope="privytics"`
  );
  expect(await response.json()).toEqual({
    jsonrpc: '2.0',
    error: { code: -32_001, message: 'Missing authentication token' },
    id: 1,
  });
});

function oldFormatToken(clientId: string): string {
  return Buffer.from(`${clientId}:${CLIENT_SECRET}`).toString('base64');
}

/** Through Elysia's query parsing, which is what picks among repeated keys. */
function postWithQueryTokens(
  tokens: string[],
  findClient: (args: { where: { id: string } }) => Promise<unknown>
) {
  const { deps } = stubAppDeps();
  const query = new URLSearchParams(
    tokens.map((token): [string, string] => ['token', token])
  );
  return mcpRoutes({
    ...deps,
    db: { client: { findUnique: findClient } } as unknown as AppDeps['db'],
    redis: { sadd: () => Promise.resolve(1) } as unknown as AppDeps['redis'],
    config: testCoreConfig({ apiPublicUrl: API_URL }),
  }).handle(
    new Request(`${API_URL}/mcp?${query}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
  );
}

test('of a repeated ?token=, the last one authenticates, as the rate limiter assumes', async () => {
  // Fresh ids: client lookups and secret checks are cached in Redis.
  const clientId = randomUUID();
  const client = {
    id: clientId,
    type: 'read',
    secret: await hashClientSecret(CLIENT_SECRET),
    projectId: 'proj-1',
    organizationId: 'org-1',
    project: null,
  };
  const findClient = mock(({ where }: { where: { id: string } }) =>
    Promise.resolve(where.id === clientId ? client : null)
  );
  const valid = oldFormatToken(clientId);
  const decoy = oldFormatToken(randomUUID());

  const lastValid = await postWithQueryTokens([decoy, valid], findClient);
  expect(lastValid.status).toBe(200);
  const listed = (await lastValid.json()) as { result: { tools: unknown[] } };
  expect(listed.result.tools.length).toBeGreaterThan(0);
  expect(findClient).toHaveBeenCalledWith(
    expect.objectContaining({ where: { id: clientId } })
  );

  const lastDecoy = await postWithQueryTokens([valid, decoy], findClient);
  expect(lastDecoy.status).toBe(401);
});
