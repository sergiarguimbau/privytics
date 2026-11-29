import { expect, test } from 'bun:test';
import { testCoreConfig } from '../../../test/config-fixture';
import { stubAppDeps } from '../../../test/http-fixtures';
import { mcpRoutes } from './mcp.routes';

const API_URL = 'https://api.privytics.test';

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
