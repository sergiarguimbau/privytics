// The MCP as an OAuth resource server, against the migrated test database:
// token verification, the per-request consent check and the per-call project
// scope. Tokens are signed here with keys the stubbed `getJwks` serves, so
// every claim can be wrong on its own.

import { afterAll, beforeAll, describe, expect, spyOn, test } from 'bun:test';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { testCoreConfig } from '../../../../test/config-fixture';
import { testServiceDeps } from '../../../../test/service-deps';
import type { ServiceDeps, Services } from '../../../services';
import type { McpHttpResult } from '../mcp.service';

const API_URL = 'http://localhost:3999';
const MCP_URL = `${API_URL}/mcp`;
const CHALLENGE = `Bearer resource_metadata="${API_URL}/.well-known/oauth-protected-resource/mcp", scope="privytics"`;
const INVALID_TOKEN_CHALLENGE = `${CHALLENGE}, error="invalid_token"`;
const PREFIX = 'mcp-oauth-test';
const RUN = `${PREFIX}-${randomUUID().slice(0, 8)}`;
const CLIENT_ID = `${RUN}-client`;
/** Milliseconds inside the second, so a seconds comparison is what passes. */
const CONSENT_AT = new Date(Math.floor(Date.now() / 1000 - 60) * 1000 + 500);
const CONSENT_SECOND = Math.floor(CONSENT_AT.getTime() / 1000);
const HOUR_SECONDS = 3600;
/** Creating and migrating the test databases on a fresh runner. */
const BOOTSTRAP_TIMEOUT_MS = 30_000;

const USER = `${RUN}-user`;
const DELETED_USER = `${RUN}-deleted`;
const REVOKED_USER = `${RUN}-revoked`;
const VIEWER_ORG = `${RUN}-viewer-org`;
const MEMBER_ORG = `${RUN}-member-org`;
const FOREIGN_ORG = `${RUN}-foreign-org`;
const VIEWER_PROJECT = `${RUN}-viewer-project`;
const DELETING_PROJECT = `${RUN}-deleting-project`;
const MEMBER_PROJECT = `${RUN}-member-project`;
const UNGRANTED_PROJECT = `${RUN}-ungranted-project`;
const FOREIGN_PROJECT = `${RUN}-foreign-project`;

const ED_KID = `${RUN}-ed`;
const EC_KID = `${RUN}-ec`;
const edKeys = generateKeyPairSync('ed25519');
const ecKeys = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const JWKS = {
  keys: [
    {
      ...edKeys.publicKey.export({ format: 'jwk' }),
      kid: ED_KID,
      alg: 'EdDSA',
    },
    {
      ...ecKeys.publicKey.export({ format: 'jwk' }),
      kid: EC_KID,
      alg: 'ES256',
    },
  ],
};

let deps: ServiceDeps;
let jwksFetches = 0;
let handleStatelessMcpRequest: typeof import('../mcp.service').handleStatelessMcpRequest;
const services = {} as Services;

function base64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function accessToken(
  overrides: Record<string, unknown> = {},
  {
    alg = 'EdDSA',
    typ = 'at+jwt',
  }: { alg?: 'EdDSA' | 'ES256'; typ?: string } = {}
): string {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: API_URL,
    aud: MCP_URL,
    sub: USER,
    client_id: CLIENT_ID,
    azp: CLIENT_ID,
    scope: 'privytics offline_access',
    iat: now,
    exp: now + HOUR_SECONDS,
    jti: randomUUID(),
    sid: randomUUID(),
    ...overrides,
  };
  const header = { alg, kid: alg === 'EdDSA' ? ED_KID : EC_KID, typ };
  const input = `${base64url(header)}.${base64url(claims)}`;
  const signature =
    alg === 'EdDSA'
      ? sign(null, Buffer.from(input), edKeys.privateKey)
      : sign('sha256', Buffer.from(input), {
          key: ecKeys.privateKey,
          dsaEncoding: 'ieee-p1363',
        });
  return `${input}.${signature.toString('base64url')}`;
}

function post(
  token: string | undefined,
  body: unknown,
  scope: ServiceDeps = deps
): Promise<McpHttpResult> {
  return handleStatelessMcpRequest(scope, services, token, body);
}

function listTools(token: string) {
  return post(token, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
}

async function callTool(name: string, args: Record<string, unknown> = {}) {
  const response = await post(accessToken(), {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name, arguments: args },
  });
  if (response.status !== 200) {
    throw new Error(`tools/call answered ${response.status}`);
  }
  return (
    response.body as {
      result: { content: [{ text: string }]; isError?: boolean };
    }
  ).result;
}

async function cleanUp() {
  await deps.db.organization.deleteMany({
    where: { id: { startsWith: PREFIX } },
  });
  await deps.db.oauthClient.deleteMany({
    where: { clientId: { startsWith: PREFIX } },
  });
  await deps.db.user.deleteMany({ where: { id: { startsWith: PREFIX } } });
}

async function createUserWithConsent(id: string, deletedAt?: Date) {
  await deps.db.user.create({
    data: { id, email: `${id}@openpanel.test`, name: 'Ada', deletedAt },
  });
  await deps.db.oauthConsent.create({
    data: {
      id: `${id}-consent`,
      clientId: CLIENT_ID,
      userId: id,
      scopes: ['privytics', 'offline_access'],
      createdAt: CONSENT_AT,
      updatedAt: CONSENT_AT,
    },
  });
}

async function createOrganization(
  id: string,
  role: string | null,
  projects: { id: string; deleteAt?: Date }[]
) {
  await deps.db.organization.create({
    data: {
      id,
      name: id,
      ...(role && {
        members: {
          create: { role, email: `${USER}@openpanel.test`, userId: USER },
        },
      }),
      projects: {
        create: projects.map((project) => ({ ...project, name: project.id })),
      },
    },
  });
}

beforeAll(async () => {
  const { bootstrapTestDatabases } = await import(
    '../../../../../../test/bootstrap-databases'
  );
  await bootstrapTestDatabases();
  ({ handleStatelessMcpRequest } = await import('../mcp.service'));
  deps = await testServiceDeps({
    config: testCoreConfig({ apiPublicUrl: API_URL }),
    auth: {
      api: {
        getJwks: async () => {
          jwksFetches++;
          return JWKS;
        },
      },
    } as unknown as ServiceDeps['auth'],
  });
  await cleanUp();

  await deps.db.oauthClient.create({
    data: {
      id: CLIENT_ID,
      clientId: CLIENT_ID,
      // Not Claude's, so the tag cannot come from the old fixed 'claude'.
      redirectUris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
    },
  });
  await createUserWithConsent(USER);
  await createUserWithConsent(DELETED_USER, new Date());
  await createUserWithConsent(REVOKED_USER);
  const { revokeOAuthGrants } = await import(
    '../../connected-apps/connected-apps.service'
  );
  await revokeOAuthGrants(deps.db, {
    userId: REVOKED_USER,
    clientId: CLIENT_ID,
  });

  await createOrganization(VIEWER_ORG, 'viewer', [
    { id: VIEWER_PROJECT },
    { id: DELETING_PROJECT, deleteAt: new Date() },
  ]);
  await createOrganization(MEMBER_ORG, 'member', [
    { id: MEMBER_PROJECT },
    { id: UNGRANTED_PROJECT },
  ]);
  // Granted one of the organization's two projects: membership is not access.
  await deps.db.member.update({
    where: {
      organizationId_userId: { organizationId: MEMBER_ORG, userId: USER },
    },
    data: {
      projectScope: 'selected',
      projects: { create: { projectId: MEMBER_PROJECT } },
    },
  });
  await createOrganization(FOREIGN_ORG, null, [{ id: FOREIGN_PROJECT }]);
}, BOOTSTRAP_TIMEOUT_MS);

afterAll(cleanUp);

describe('the 401 challenge', () => {
  test('a request without a token, initialize included, names the metadata and the scope', async () => {
    const response = await post(undefined, {
      jsonrpc: '2.0',
      id: 7,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'test', version: '0' },
      },
    });
    expect(response).toEqual({
      status: 401,
      headers: { 'www-authenticate': CHALLENGE },
      body: {
        jsonrpc: '2.0',
        error: { code: -32_001, message: 'Missing authentication token' },
        id: 7,
      },
    });
  });

  test('without OAuth a JWT is refused and the challenge names no metadata', async () => {
    const withoutOAuth = await testServiceDeps({ auth: deps.auth });
    const response = await post(
      accessToken(),
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      withoutOAuth
    );
    expect(response.status).toBe(401);
    expect(response.headers).toEqual({
      'www-authenticate': 'Bearer scope="privytics", error="invalid_token"',
    });
  });
});

describe('access token verification', () => {
  test('a valid token lists the tools, with projectId optional', async () => {
    const response = await listTools(accessToken());
    expect(response.status).toBe(200);
    const { tools } = (
      response.body as {
        result: {
          tools: {
            name: string;
            inputSchema: { properties?: object; required?: string[] };
          }[];
        };
      }
    ).result;
    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    expect(byName.has('list_projects')).toBe(true);
    expect(byName.has('create_dashboard')).toBe(true);
    const { properties, required = [] } =
      byName.get('query_events')?.inputSchema ?? {};
    expect(properties).toHaveProperty('projectId');
    expect(required).not.toContain('projectId');
  });

  test('a token issued in the consent second counts as after it', async () => {
    expect((await listTools(accessToken({ iat: CONSENT_SECOND }))).status).toBe(
      200
    );
  });

  const REJECTED: [string, string][] = [
    ['another audience', accessToken({ aud: `${API_URL}/other` })],
    ['an audience list', accessToken({ aud: [MCP_URL, `${API_URL}/other`] })],
    ['another issuer', accessToken({ iss: 'https://evil.test' })],
    ['ES256 instead of EdDSA', accessToken({}, { alg: 'ES256' })],
    ['another type', accessToken({}, { typ: 'JWT' })],
    ['no exp', accessToken({ exp: undefined })],
    [
      'an expired token',
      accessToken({ exp: Math.floor(Date.now() / 1000) - 60 }),
    ],
    ['no iat', accessToken({ iat: undefined })],
    ['no scope', accessToken({ scope: undefined })],
    ['no privytics scope', accessToken({ scope: 'offline_access' })],
    ['no client', accessToken({ client_id: undefined, azp: undefined })],
    ['a DPoP binding', accessToken({ cnf: { jkt: 'thumbprint' } })],
    ['a revoked consent', accessToken({ sub: REVOKED_USER })],
    ['a deleted user', accessToken({ sub: DELETED_USER })],
    ['an iat before the consent', accessToken({ iat: CONSENT_SECOND - 1 })],
    [
      'another client',
      accessToken({ client_id: `${RUN}-other`, azp: `${RUN}-other` }),
    ],
    ['a bad signature', `${accessToken().slice(0, -4)}AAAA`],
    ['a token in four parts', `${accessToken()}.extra`],
    // Base64 decoders skip a dot, so this must not reach the old-token check.
    [
      'an old-format token with a dot in it',
      `.${Buffer.from(`${randomUUID()}:secret`).toString('base64')}`,
    ],
  ];

  for (const [label, token] of REJECTED) {
    test(`401s ${label}`, async () => {
      const response = await listTools(token);
      expect({
        label,
        status: response.status,
        headers: response.headers,
      }).toEqual({
        label,
        status: 401,
        headers: { 'www-authenticate': INVALID_TOKEN_CHALLENGE },
      });
    });
  }

  test('the key set is fetched once, not on every request', async () => {
    await listTools(accessToken());
    const before = jwksFetches;
    await listTools(accessToken());
    await listTools(accessToken());
    expect(before).toBeGreaterThan(0);
    expect(jwksFetches).toBe(before);
  });
});

describe('the user context', () => {
  test('list_projects shows every project the user can open, across workspaces', async () => {
    const result = await callTool('list_projects');
    expect(result.isError).toBeUndefined();
    const listed = JSON.parse(result.content[0].text) as {
      organizations: { id: string; role: string }[];
      projects: { id: string; access: string }[];
    };
    expect(
      listed.organizations
        .map(({ id, role }) => ({ id, role }))
        .sort((a, b) => a.id.localeCompare(b.id))
    ).toEqual([
      { id: MEMBER_ORG, role: 'member' },
      { id: VIEWER_ORG, role: 'viewer' },
    ]);
    expect(
      listed.projects
        .map(({ id, access }) => ({ id, access }))
        .sort((a, b) => a.id.localeCompare(b.id))
    ).toEqual([
      { id: MEMBER_PROJECT, access: 'write' },
      { id: VIEWER_PROJECT, access: 'read' },
    ]);
  });

  test('a project in a workspace the user is not in is refused', async () => {
    const result = await callTool('get_dashboard', {
      projectId: FOREIGN_PROJECT,
      dashboardId: 'any',
    });
    expect(result).toEqual({
      content: [
        {
          type: 'text',
          text: 'Project not found or you do not have access to it.',
        },
      ],
      isError: true,
    } as never);
  });

  test('a project the user was not granted in their own workspace is refused', async () => {
    const result = await callTool('list_dashboards', {
      projectId: UNGRANTED_PROJECT,
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      'Project not found or you do not have access to it.'
    );
  });

  test('a project pending deletion is refused', async () => {
    const result = await callTool('list_dashboards', {
      projectId: DELETING_PROJECT,
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      'Project not found or you do not have access to it.'
    );
  });

  test('a viewer gets the read-only error from a write tool', async () => {
    const result = await callTool('create_dashboard', {
      projectId: VIEWER_PROJECT,
      name: 'Nope',
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      'You have read-only access to this project.'
    );
    expect(
      await deps.db.dashboard.count({ where: { projectId: VIEWER_PROJECT } })
    ).toBe(0);
  });

  test('a member writes, and the dashboard lands in the project organization', async () => {
    const result = await callTool('create_dashboard', {
      projectId: MEMBER_PROJECT,
      name: 'Launch',
    });
    expect(result.isError).toBeUndefined();
    const created = JSON.parse(result.content[0].text) as {
      dashboard: {
        organizationId: string;
        projectId: string;
        dashboard_url: string;
      };
    };
    expect(created.dashboard).toMatchObject({
      organizationId: MEMBER_ORG,
      projectId: MEMBER_PROJECT,
    });
    // Links are built from the organization the call was scoped to.
    expect(created.dashboard.dashboard_url).toContain(
      `/${MEMBER_ORG}/${MEMBER_PROJECT}/`
    );
  });

  test("the token's client reaches create_project, which tags the workspace", async () => {
    const result = await callTool('create_project', {
      name: `${PREFIX} via chatgpt`,
      types: ['website'],
      domain: 'https://via-chatgpt.test',
      workspaceName: `${PREFIX} via chatgpt`,
    });
    expect(result.isError).toBeUndefined();
    const { organizationId } = JSON.parse(result.content[0].text) as {
      organizationId: string;
    };
    const organization = await deps.db.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    expect(organization.attribution).toMatchObject({ utmSource: 'chatgpt' });
    await deps.db.organization.delete({ where: { id: organizationId } });
  });

  test('a refused call is logged as a failed result', async () => {
    const info = spyOn(deps.logger, 'info');
    try {
      await callTool('list_dashboards', { projectId: FOREIGN_PROJECT });
      expect(info).toHaveBeenCalledWith(
        expect.objectContaining({ tool: 'list_dashboards', isError: true }),
        'MCP tool result'
      );
    } finally {
      info.mockRestore();
    }
  });

  test('a project tool without a projectId is refused before it runs', async () => {
    const result = await callTool('list_dashboards');
    expect(result.isError).toBe(true);
    // Both projects are named, so the assistant can repeat the call at once.
    expect(result.content[0].text).toContain(`${MEMBER_PROJECT} (`);
    expect(result.content[0].text).toContain(`${VIEWER_PROJECT} (`);
    expect(result.content[0].text).not.toContain(UNGRANTED_PROJECT);
    expect(result.content[0].text).not.toContain(FOREIGN_PROJECT);
  });

  test('an unknown tool is refused, with or without a project', async () => {
    const without = await callTool('drop_everything');
    expect(without).toMatchObject({
      isError: true,
      content: [{ text: 'Unknown tool: drop_everything' }],
    });
    const withProject = await post(accessToken(), {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'drop_everything',
        arguments: { projectId: MEMBER_PROJECT },
      },
    });
    const body = withProject.body as {
      error?: unknown;
      result?: { isError?: boolean };
    };
    expect(body.error !== undefined || body.result?.isError === true).toBe(
      true
    );
  });
});

describe('someone without data of their own', () => {
  const DEMO = 'https://demo.test';
  const NEWCOMER = `${RUN}-newcomer`;
  const SOLO = `${RUN}-solo`;
  const SOLO_ORG = `${RUN}-solo-org`;
  const SOLO_PROJECT = `${RUN}-solo-project`;
  let withShop: ServiceDeps;

  async function call(
    userId: string,
    name: string,
    args: Record<string, unknown> = {},
    scope = withShop
  ) {
    const { body } = await post(
      accessToken({ sub: userId }),
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      },
      scope
    );
    const { result } = body as {
      result: {
        content: { text: string }[];
        isError?: boolean;
        structuredContent?: unknown;
      };
    };
    return {
      isError: result.isError === true,
      texts: result.content.map(({ text }) => text),
      structuredContent: result.structuredContent,
    };
  }

  beforeAll(async () => {
    withShop = await testServiceDeps({
      config: testCoreConfig({
        apiPublicUrl: API_URL,
        // The shop belongs to a workspace nobody here is a member of.
        sampleProject: { id: FOREIGN_PROJECT, dashboardUrl: DEMO },
      }),
      auth: deps.auth,
      clients: {} as ServiceDeps['clients'],
      buffers: {} as ServiceDeps['buffers'],
      queues: {} as ServiceDeps['queues'],
    });
    await createUserWithConsent(NEWCOMER);
    await createUserWithConsent(SOLO);
    await deps.db.organization.create({
      data: {
        id: SOLO_ORG,
        name: 'Solo workspace',
        members: {
          create: {
            role: 'owner',
            email: `${SOLO}@openpanel.test`,
            userId: SOLO,
          },
        },
        projects: { create: { id: SOLO_PROJECT, name: SOLO_PROJECT } },
      },
    });
  });

  test('list_projects offers the example shop, apart from their projects', async () => {
    const { texts } = await call(NEWCOMER, 'list_projects');
    const listed = JSON.parse(texts[0] ?? '');
    expect(listed.projects).toEqual([]);
    expect(listed.nextStep).toContain('create_project');
    expect(listed.sampleProject).toMatchObject({
      id: FOREIGN_PROJECT,
      dashboardUrl: `${DEMO}/${FOREIGN_ORG}/${FOREIGN_PROJECT}`,
    });
  });

  test('the shop answers with a label first and links to the demo', async () => {
    const answer = await call(NEWCOMER, 'get_dashboard_urls', {
      projectId: FOREIGN_PROJECT,
    });
    expect(answer.isError).toBe(false);
    expect(answer.texts[0]).toContain('Example data');
    const urls = JSON.parse(answer.texts[1] ?? '') as Record<string, string>;
    expect(Object.values(urls).every((url) => url.startsWith(DEMO))).toBe(true);
    expect(urls).not.toHaveProperty('insights');
  });

  test('nothing in the shop can be changed or set up', async () => {
    const { TOOL_ANNOTATIONS } = await import('./tool-annotations');
    const refused = Object.entries(TOOL_ANNOTATIONS)
      .filter(
        ([name, { readOnlyHint }]) =>
          name !== 'create_project' &&
          (!readOnlyHint ||
            name === 'get_install_snippet' ||
            name === 'check_events')
      )
      .map(([name]) => name);
    expect(refused.length).toBeGreaterThan(8);
    for (const name of refused) {
      const answer = await call(NEWCOMER, name, {
        projectId: FOREIGN_PROJECT,
        name: 'Nope',
      });
      expect({ name, ...answer }).toMatchObject({
        name,
        isError: true,
        texts: [expect.stringContaining('can only be read')],
      });
    }
    expect(
      await deps.db.dashboard.count({ where: { projectId: FOREIGN_PROJECT } })
    ).toBe(0);
  });

  test('only the shop opens up, and only where it is configured', async () => {
    const denied = {
      isError: true,
      texts: ['Project not found or you do not have access to it.'],
    };
    expect(
      await call(NEWCOMER, 'list_dashboards', { projectId: MEMBER_PROJECT })
    ).toMatchObject(denied);
    expect(
      await call(
        NEWCOMER,
        'list_dashboards',
        { projectId: FOREIGN_PROJECT },
        deps
      )
    ).toMatchObject(denied);
  });

  test('a call without a project never falls back to the shop', async () => {
    const answer = await call(NEWCOMER, 'list_dashboards');
    expect(answer.isError).toBe(true);
    expect(answer.texts[0]).toContain('You cannot open any project yet');
  });

  test('a single project is used without naming it', async () => {
    const answer = await call(SOLO, 'get_dashboard_urls');
    expect(answer.isError).toBe(false);
    expect(answer.texts).toHaveLength(1);
    expect(answer.texts[0]).toContain(`/${SOLO_ORG}/${SOLO_PROJECT}`);
  });

  test('get_account says whose connection it is, without name or email', async () => {
    const answer = await call(SOLO, 'get_account');
    expect(answer.structuredContent).toEqual({
      id: SOLO,
      nickname: 'Solo workspace',
    });
    expect(JSON.parse(answer.texts[0] ?? '')).toEqual({
      id: SOLO,
      nickname: 'Solo workspace',
    });
    const newcomer = await call(NEWCOMER, 'get_account');
    expect(newcomer.structuredContent).toEqual({ id: NEWCOMER });
    const { body } = await listTools(accessToken());
    const { tools } = (body as { result: { tools: { name: string }[] } })
      .result;
    expect(tools.find(({ name }) => name === 'get_account')).toMatchObject({
      _meta: { 'openai/profile': true },
      outputSchema: { required: ['id'] },
      annotations: { readOnlyHint: true },
    });
  });
});
