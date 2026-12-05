import {
  McpServer,
  type RegisteredTool,
} from '@modelcontextprotocol/sdk/server/mcp.js';
import { TOOL_ANNOTATIONS } from './tool-annotations';
import { registerAllTools } from './tools/index';
import type { McpToolDeps } from './tools/shared';

const SERVER_NAME = 'Privytics';
const SERVER_VERSION = '1.0.0';

/**
 * Create a configured McpServer for one authenticated request. Tool handlers
 * close over `deps` because the SDK's handler signature has no context parameter.
 */
export function createMcpServer(tools: McpToolDeps): McpServer {
  const server = new McpServer(
    {
      name: SERVER_NAME,
      version: SERVER_VERSION,
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  annotateTools(server);
  registerAllTools(server, tools);

  return server;
}

/**
 * Applies TOOL_ANNOTATIONS inside `server.tool`, so the upstream tool files
 * keep their registration calls unchanged.
 */
function annotateTools(server: McpServer): void {
  const register = server.tool.bind(server) as (
    name: string,
    ...rest: unknown[]
  ) => RegisteredTool;

  server.tool = ((name: string, ...rest: unknown[]) => {
    const annotations = TOOL_ANNOTATIONS[name];
    if (!annotations) {
      throw new Error(`MCP tool ${name} has no entry in TOOL_ANNOTATIONS`);
    }
    const { title, ...hints } = annotations;
    const tool = register(name, ...rest);
    // Directories read the display name from annotations.title.
    tool.update({
      title,
      annotations: { title, ...hints, openWorldHint: false },
    });
    return tool;
  }) as McpServer['tool'];
}
