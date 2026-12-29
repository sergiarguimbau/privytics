import {
  McpServer,
  type RegisteredTool,
} from '@modelcontextprotocol/sdk/server/mcp.js';
import { TOOL_ANNOTATIONS } from './tool-annotations';
import { registerAllTools } from './tools/index';
import type { McpToolDeps } from './tools/shared';

const SERVER_NAME = 'Privytics';
const SERVER_VERSION = '1.0.0';
/** Assistants read this once per connection; the first 512 characters count most. */
const USER_INSTRUCTIONS =
  'Privytics is web and product analytics. list_projects shows what the account can open; with a single project, projectId can be left out of every tool. Setting up a new site or app takes three steps, and works on localhost before it is online: create_project, get_install_snippet for the code, and check_events to see that events arrive.';
const SAMPLE_INSTRUCTIONS =
  "While no project has data, list_projects also returns sampleProject, an example shop with made-up figures. It suits questions asked before the user's own data exists, as long as the answer says that the data is an example.";

function instructionsFor({ context, deps }: McpToolDeps): string | undefined {
  if (context.clientType !== 'user') {
    return;
  }
  return deps.config.sampleProject
    ? `${USER_INSTRUCTIONS} ${SAMPLE_INSTRUCTIONS}`
    : USER_INSTRUCTIONS;
}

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
      instructions: instructionsFor(tools),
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
