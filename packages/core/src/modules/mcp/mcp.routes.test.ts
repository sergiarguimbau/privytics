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
