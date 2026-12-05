import { describe, expect, it } from 'bun:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  testCoreConfig,
  withSearchConsole,
} from '../../../../test/config-fixture';
import type { ServiceDeps, Services } from '../../../services';
import type { CoreConfig } from '../../../config';
import type { McpAuthContext } from './auth';
import { createMcpServer } from './server';
import { TOOL_ANNOTATIONS } from './tool-annotations';
import { registerDashboardManagementTools } from './tools/dashboard-management';
import type { McpToolDeps } from './tools/shared';

const CONTEXTS: Record<McpAuthContext['clientType'], McpAuthContext> = {
  read: {
    projectId: 'project-1',
    organizationId: 'organization-1',
    clientType: 'read',
    canWrite: false,
  },
  root: {
    projectId: null,
    organizationId: 'organization-1',
    clientType: 'root',
    canWrite: true,
  },
  // What `tools/list` sees for an OAuth user: no project yet.
  user: {
    projectId: null,
    organizationId: '',
    clientType: 'user',
    userId: 'user-1',
    oauthClientId: 'oauth-client-1',
    canWrite: false,
  },
};

const SEARCH_CONSOLE_CONFIG = withSearchConsole(testCoreConfig());

// Registration reads only the context and the config; no handler runs here.
function toolsFor(
  context: McpAuthContext,
  config = SEARCH_CONSOLE_CONFIG
): McpToolDeps {
  return {
    context,
    deps: { config } as ServiceDeps,
    services: {} as Services,
    dbJsonNull: null,
  };
}

async function listTools(context: McpAuthContext, config?: CoreConfig) {
  const server = createMcpServer(toolsFor(context, config));
  const client = new Client({ name: 'annotations-test', version: '0' });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    return (await client.listTools()).tools;
  } finally {
    await client.close();
    await server.close();
  }
}

function dashboardToolNames(context: McpAuthContext): string[] {
  const names: string[] = [];
  const recorder = {
    tool: (name: string) => {
      names.push(name);
    },
  } as unknown as McpServer;
  registerDashboardManagementTools(recorder, toolsFor(context));
  return names;
}

describe('tool annotations', () => {
  for (const [label, context] of Object.entries(CONTEXTS)) {
    // OpenAI's directory review wants all three hints as explicit booleans.
    it(`gives every ${label} tool a title and three boolean hints`, async () => {
      const tools = await listTools(context);
      expect(tools.length).toBeGreaterThan(0);
      for (const tool of tools) {
        expect({
          name: tool.name,
          title: tool.title,
          annotationTitle: tool.annotations?.title,
          readOnlyHint: tool.annotations?.readOnlyHint,
          destructiveHint: tool.annotations?.destructiveHint,
          openWorldHint: tool.annotations?.openWorldHint,
        }).toEqual({
          name: tool.name,
          title: expect.any(String),
          annotationTitle: tool.title,
          readOnlyHint: expect.any(Boolean),
          destructiveHint: expect.any(Boolean),
          openWorldHint: false,
        });
        const readOnlyButDestructive =
          tool.annotations?.readOnlyHint === true &&
          tool.annotations.destructiveHint !== false;
        expect({ name: tool.name, readOnlyButDestructive }).toEqual({
          name: tool.name,
          readOnlyButDestructive: false,
        });
      }
    });
  }

  it('lists no Search Console tool where it cannot be connected', async () => {
    for (const context of Object.values(CONTEXTS)) {
      const names = (await listTools(context, testCoreConfig())).map(
        (tool) => tool.name
      );
      expect(names.length).toBeGreaterThan(0);
      expect(names.filter((name) => name.startsWith('gsc_'))).toEqual([]);
    }
  });

  it('has no entry without a registered tool', async () => {
    const lists = await Promise.all(Object.values(CONTEXTS).map((context) => listTools(context)));
    const registered = new Set(lists.flat().map((tool) => tool.name));
    const orphans = Object.keys(TOOL_ANNOTATIONS).filter(
      (name) => !registered.has(name)
    );
    expect(orphans).toEqual([]);
  });

  it('marks exactly the dashboard write tools as not read-only', async () => {
    const readTools = new Set(dashboardToolNames(CONTEXTS.read));
    const writeTools = dashboardToolNames(CONTEXTS.root).filter(
      (name) => !readTools.has(name)
    );
    const notReadOnly = (await listTools(CONTEXTS.root))
      .filter((tool) => tool.annotations?.readOnlyHint === false)
      .map((tool) => tool.name);
    expect(writeTools.length).toBeGreaterThan(0);
    expect(notReadOnly.sort()).toEqual(writeTools.sort());
    // A user without write access still sees them; calling one is refused.
    expect(dashboardToolNames(CONTEXTS.user)).toEqual(
      dashboardToolNames(CONTEXTS.root)
    );
    const userNotReadOnly = (await listTools(CONTEXTS.user))
      .filter((tool) => tool.annotations?.readOnlyHint === false)
      .map((tool) => tool.name);
    expect(userNotReadOnly.sort()).toEqual(
      [...writeTools, 'create_project'].sort()
    );
  });

  it('registers create_project for users only, the setup reads everywhere', async () => {
    for (const [label, context] of Object.entries(CONTEXTS)) {
      const names = new Set(
        (await listTools(context)).map((tool) => tool.name)
      );
      expect({
        label,
        createProject: names.has('create_project'),
        snippet: names.has('get_install_snippet'),
        checkEvents: names.has('check_events'),
      }).toEqual({
        label,
        createProject: label === 'user',
        snippet: true,
        checkEvents: true,
      });
    }
  });
});
