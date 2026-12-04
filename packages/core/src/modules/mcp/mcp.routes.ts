// MCP's stateless POST transport, mounted at `/mcp`.
//
// `http/rate-limit.ts` limits it per client id in an old token or per OAuth
// access token, under a per-IP budget.
//
// The JSON-RPC body comes off the CONTEXT, not from `request.json`: Elysia has
// already consumed the stream by the time the handler runs, and reading it
// twice throws "Body already used" (caught by the auth contracts).

import { defineRoutes } from '../../http/define';
import { bearerToken } from '../../shared/bearer-token';
import {
  MCP_RESOURCE_NAME,
  MCP_SCOPE,
  mcpResourceUrl,
} from '../auth/auth.constants';
import { PROTECTED_RESOURCE_PATH } from './src/oauth';

const METHOD_NOT_ALLOWED = 405;
const NOT_FOUND = 404;
const JSONRPC_METHOD_NOT_FOUND = -32_601;
const PROTECTED_RESOURCE_CACHE_CONTROL = 'public, max-age=300';
const RESOURCE_DOCUMENTATION = 'https://privytics.com/docs/claude';

/**
 * A stateless MCP server speaks POST only. Without these the other methods
 * fell through to the framework's 404, which tells a client the endpoint does
 * not exist rather than that it used the wrong method. The MCP spec asks for
 * 405 with an `Allow` header.
 */
const methodNotAllowedBody = {
  jsonrpc: '2.0',
  error: { code: JSONRPC_METHOD_NOT_FOUND, message: 'Method Not Allowed' },
  id: null,
};

/** Privytics: `resource` must be exactly the URL people add as the connector. */
function protectedResourceMetadata(apiPublicUrl: string) {
  return {
    resource: mcpResourceUrl(apiPublicUrl),
    authorization_servers: [apiPublicUrl],
    scopes_supported: [MCP_SCOPE],
    bearer_methods_supported: ['header'],
    resource_name: MCP_RESOURCE_NAME,
    resource_documentation: RESOURCE_DOCUMENTATION,
  };
}

export const mcpRoutes = defineRoutes((app, deps) => {
  const { apiPublicUrl } = deps.config;
  const metadata = () =>
    apiPublicUrl
      ? Response.json(protectedResourceMetadata(apiPublicUrl), {
          headers: { 'cache-control': PROTECTED_RESOURCE_CACHE_CONTROL },
        })
      : new Response('Not Found', { status: NOT_FOUND });
  return app
    .get(PROTECTED_RESOURCE_PATH, metadata)
    .get(`${PROTECTED_RESOURCE_PATH}/mcp`, metadata)
    .get('/mcp', ({ set }) => {
      set.status = METHOD_NOT_ALLOWED;
      set.headers.allow = 'POST';
      return methodNotAllowedBody;
    })
    .delete('/mcp', ({ set }) => {
      set.status = METHOD_NOT_ALLOWED;
      set.headers.allow = 'POST';
      return methodNotAllowedBody;
    })
    .post('/mcp', async ({ body, ctx, request, set }) => {
      // Never the query: a token in a URL ends up in logs and browser history.
      const token = bearerToken(request.headers.get('authorization'));
      const {
        status,
        headers,
        body: responseBody,
      } = await ctx.services.mcp.handleStatelessMcpRequest(token, body);
      set.status = status;
      Object.assign(set.headers, headers);
      return responseBody;
    });
});
