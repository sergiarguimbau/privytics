// The onboarding tools against the migrated test databases: create_project
// with the free-plan rules, get_install_snippet and check_events. Billing
// only exists on Cloud, so the suite unpins SELF_HOSTED.

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { FREE_TIER_EVENTS_LIMIT } from '@openpanel/payments/prices';
import { testCoreConfig } from '../../../../../test/config-fixture';
import { testServiceDeps } from '../../../../../test/service-deps';
import type { ServiceDeps, Services } from '../../../../services';
import { LOCAL_DEV_ORIGIN } from '../../../onboarding/onboarding.constants';
import type { McpAuthContext } from '../auth';

const PREFIX = 'mcp-setup-test';
const RUN = `${PREFIX}-${randomUUID().slice(0, 8)}`;
const DASHBOARD = 'https://dash.test';
const API = 'https://api.test';
const BOOTSTRAP_TIMEOUT_MS = 30_000;
const FOR_GUIDES_DIR = `${import.meta.dir}/../../../../../../../apps/public/content/for`;
const PLANS_URL = 'https://privytics.com/#pricing';
/** OAuth clients as each assistant registers them, by its callback. */
const OAUTH_CLIENTS = {
  claude: {
    clientId: `${RUN}-claude`,
    redirectUris: ['https://claude.ai/api/mcp/auth_callback'],
  },
  chatgpt: {
    clientId: `${RUN}-chatgpt`,
    redirectUris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
  },
  other: {
    clientId: `${RUN}-other`,
    redirectUris: ['http://127.0.0.1:33418/callback'],
  },
};

const user = (label: string) => `${RUN}-${label}`;

let deps: ServiceDeps;
let services: Services;
let createMcpServer: typeof import('../server').createMcpServer;
let scopeToProject: typeof import('../oauth').scopeToProject;
let installGuideUrl: typeof import('./setup').installGuideUrl;
let fixtures: typeof import('../../../../../../../test/fixtures');
const selfHostedEnv = process.env.SELF_HOSTED;
const eventProjects: string[] = [];

interface ToolAnswer {
  isError: boolean;
  text: string;
  json: any;
}

type UserContext = Extract<McpAuthContext, { clientType: 'user' }>;

function userContext(
  userId: string,
  oauthClientId = OAUTH_CLIENTS.claude.clientId
): UserContext {
  return {
    clientType: 'user',
    userId,
    oauthClientId,
    organizationId: '',
    projectId: null,
    canWrite: false,
  };
}

async function callTool(
  context: McpAuthContext,
  name: string,
  args: Record<string, unknown>
): Promise<ToolAnswer> {
  const server = createMcpServer({ context, deps, services, dbJsonNull: null });
  const client = new Client({ name: 'setup-test', version: '0' });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    const result = await client.callTool({ name, arguments: args });
    const text = (result.content as [{ text: string }])[0].text;
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      // A thrown error answers plain text.
    }
    return { isError: result.isError === true, text, json };
  } finally {
    await client.close();
    await server.close();
  }
}

/** What `mcp.service.ts` does for a user: scope to the named project, then run. */
async function callAsUser(
  userId: string,
  name: string,
  args: Record<string, unknown> = {}
): Promise<ToolAnswer> {
  const scoped = await scopeToProject(deps, userContext(userId), {
    name,
    arguments: args,
  });
  if (typeof scoped === 'string') {
    return { isError: true, text: scoped, json: null };
  }
  return callTool(scoped, name, args);
}

async function createUser(label: string) {
  const id = user(label);
  await deps.db.user.create({
    data: { id, email: `${id}@openpanel.test`, name: label },
  });
  return id;
}

async function createOrganization(
  id: string,
  {
    ownerId,
    members = [],
    eventsLimit = FREE_TIER_EVENTS_LIMIT,
    eventsExceededAt,
    windDownStep,
  }: {
    ownerId: string;
    members?: { userId: string; role: string }[];
    eventsLimit?: number;
    eventsExceededAt?: Date;
    windDownStep?: string;
  }
) {
  await deps.db.organization.create({
    data: {
      id,
      name: `${id} name`,
      createdByUserId: ownerId,
      subscriptionStatus: 'free',
      subscriptionPeriodEventsLimit: eventsLimit,
      subscriptionPeriodEventsCountExceededAt: eventsExceededAt,
      windDownStep,
      members: {
        create: [{ userId: ownerId, role: 'owner' }, ...members].map(
          (member) => ({ ...member, email: `${member.userId}@openpanel.test` })
        ),
      },
    },
  });
}

async function createProject(
  id: string,
  organizationId: string,
  data: {
    name?: string;
    domain?: string;
    firstEventAt?: Date;
    cors?: string[];
  } = {}
) {
  await deps.db.project.create({
    data: {
      id,
      name: data.name ?? id,
      domain: data.domain,
      organizationId,
      types: ['website'],
      cors: data.cors ?? ['https://example.com'],
      firstEventAt: data.firstEventAt,
      clients: {
        create: { organizationId, name: 'Client', type: 'write' },
      },
    },
  });
}

async function insertEvent(projectId: string, minutesAgo: number) {
  eventProjects.push(projectId);
  await deps.ch.insert({
    table: 'events',
    values: [
      fixtures.buildEvent(
        new Date(),
        projectId,
        randomUUID(),
        'screen_view',
        'profile-ada',
        'session-ada',
        0,
        minutesAgo
      ),
    ],
    format: 'JSONEachRow',
  });
}

function ownedOrganizations(userId: string) {
  return deps.db.organization.findMany({
    where: { createdByUserId: userId },
    include: { projects: true },
    orderBy: { createdAt: 'asc' },
  });
}

async function cleanUp() {
  await deps.db.organization.deleteMany({
    where: {
      OR: [
        { id: { startsWith: PREFIX } },
        { createdByUserId: { startsWith: PREFIX } },
      ],
    },
  });
  await deps.db.user.deleteMany({ where: { id: { startsWith: PREFIX } } });
  await deps.db.oauthClient.deleteMany({
    where: { clientId: { startsWith: PREFIX } },
  });
}

beforeAll(async () => {
  process.env.SELF_HOSTED = 'false';
  const { bootstrapTestDatabases } = await import(
    '../../../../../../../test/bootstrap-databases'
  );
  await bootstrapTestDatabases();
  fixtures = await import('../../../../../../../test/fixtures');
  ({ createMcpServer } = await import('../server'));
  ({ scopeToProject } = await import('../oauth'));
  ({ installGuideUrl } = await import('./setup'));
  const { createServices } = await import('../../../../services');
  deps = await testServiceDeps({
    config: testCoreConfig({ dashboardUrl: DASHBOARD, apiPublicUrl: API }),
  });
  services = createServices(deps);
  await cleanUp();
  for (const client of Object.values(OAUTH_CLIENTS)) {
    await deps.db.oauthClient.create({
      data: { id: client.clientId, ...client },
    });
  }
}, BOOTSTRAP_TIMEOUT_MS);

afterAll(async () => {
  await cleanUp();
  for (const projectId of eventProjects) {
    await fixtures.teardownFixtures(projectId);
  }
  process.env.SELF_HOSTED = selfHostedEnv;
});

describe('create_project', () => {
  beforeAll(async () => {
    const labels = [
      'ada',
      'gus',
      'hana',
      'owner',
      'bea',
      'hal',
      'ivy',
      'cy',
      'dee',
      'jun',
      'kim',
    ];
    for (const label of labels) {
      await createUser(label);
    }
    await createOrganization(`${RUN}-gus`, { ownerId: user('gus') });
    await createOrganization(`${RUN}-hana`, { ownerId: user('hana') });
    await createOrganization(`${RUN}-team`, {
      ownerId: user('owner'),
      members: [{ userId: user('bea'), role: 'member' }],
    });
    await createOrganization(`${RUN}-admins`, {
      ownerId: user('hal'),
      members: [{ userId: user('ivy'), role: 'admin' }],
    });
    await createOrganization(`${RUN}-winding`, {
      ownerId: user('kim'),
      windDownStep: 'blocked',
    });
    await createOrganization(`${RUN}-exceeded`, {
      ownerId: user('kim'),
      eventsExceededAt: new Date(),
    });
  });

  test('a user without a workspace gets their first one, with the free plan', async () => {
    const ada = user('ada');
    const answer = await callAsUser(ada, 'create_project', {
      name: `${RUN} Ada site`,
      types: ['website'],
      domain: 'http://localhost:3000/',
    });
    expect(answer.isError).toBe(false);
    const [organization] = await ownedOrganizations(ada);
    expect(organization?.name).toBe(`${RUN} Ada site`);
    expect(organization?.subscriptionPeriodEventsLimit).toBe(
      FREE_TIER_EVENTS_LIMIT
    );
    expect(organization?.attribution).toMatchObject({ utmSource: 'claude' });
    // Not online yet: whatever address it is published at must work.
    const origins = ['*'];
    expect(organization?.projects[0]?.cors).toEqual(origins);
    expect(answer.json).toEqual({
      projectId: organization?.projects[0]?.id,
      organizationId: organization?.id,
      clientId: expect.any(String),
      allowedOrigins: origins,
      dashboardUrl: `${DASHBOARD}/${organization?.id}/${organization?.projects[0]?.id}`,
      eventsAccepted: true,
      nextStep: expect.stringContaining('get_install_snippet'),
    });
    expect(answer.text).not.toContain('mcpToken');
  });

  test('a name without Latin letters or digits still gets usable ids', async () => {
    const answer = await callAsUser(user('jun'), 'create_project', {
      name: '日本語サイト',
      types: ['website'],
      domain: 'https://jun.example',
    });
    expect(answer.isError).toBe(false);
    const [organization] = await ownedOrganizations(user('jun'));
    const projectId = organization?.projects[0]?.id;
    expect(organization?.id).toMatch(/^organization-\d{4}$/);
    expect(projectId).toMatch(/^project-\d{4}$/);
    expect(answer.json).toMatchObject({
      projectId,
      organizationId: organization?.id,
      dashboardUrl: `${DASHBOARD}/${organization?.id}/${projectId}`,
      eventsAccepted: true,
    });
    expect(
      await callAsUser(user('jun'), 'check_events', { projectId })
    ).toMatchObject({ isError: false, json: { status: 'none_yet' } });
  });

  test('with workspaces and no target, it lists them', async () => {
    const answer = await callAsUser(user('gus'), 'create_project', {
      name: 'Another site',
      types: ['website'],
      domain: 'https://gus.example',
    });
    expect(answer).toMatchObject({
      isError: true,
      json: {
        error: `You belong to 1 workspace: ${RUN}-gus (${RUN}-gus name). Pass organizationId, or workspaceName to create a new workspace.`,
      },
    });
  });

  test('a second owned workspace has no free events and says so', async () => {
    const answer = await callAsUser(user('hana'), 'create_project', {
      name: 'Hana backend',
      types: ['backend'],
      workspaceName: `${RUN} Hana second`,
    });
    const organizations = await ownedOrganizations(user('hana'));
    expect(organizations).toHaveLength(2);
    expect(organizations[1]?.subscriptionPeriodEventsLimit).toBe(0);
    expect(answer.isError).toBe(false);
    const projectId = organizations[1]?.projects[0]?.id;
    expect(answer.json).toMatchObject({
      organizationId: organizations[1]?.id,
      secretHint: expect.stringContaining(
        `${DASHBOARD}/${organizations[1]?.id}/${projectId}/settings/clients`
      ),
      // A backend has no browser origin to allow.
      allowedOrigins: [],
      eventsAccepted: false,
      plansUrl: PLANS_URL,
    });
    // Assistant directories refuse tools that return secrets.
    expect(answer.json).not.toHaveProperty('clientSecret');
    expect(organizations[1]?.projects[0]?.cors).toEqual([]);
  });

  test('an invited member who owns nothing gets the free plan on a new workspace', async () => {
    const bea = user('bea');
    const answer = await callAsUser(bea, 'create_project', {
      name: 'Bea app',
      types: ['app'],
      workspaceName: `${RUN} Bea own`,
      allowedOrigins: ['https://bea.example'],
    });
    expect(answer.isError).toBe(false);
    const [organization] = await ownedOrganizations(bea);
    expect(organization?.subscriptionPeriodEventsLimit).toBe(
      FREE_TIER_EVENTS_LIMIT
    );
    expect(organization?.projects[0]?.cors).toEqual(['https://bea.example']);
    expect(answer.json.eventsAccepted).toBe(true);
  });

  test('a member may not add a project to the workspace; its owner may, once on free', async () => {
    const asMember = await callAsUser(user('bea'), 'create_project', {
      name: 'Bea site',
      types: ['website'],
      domain: 'https://team.example',
      organizationId: `${RUN}-team`,
    });
    expect(asMember).toMatchObject({
      isError: true,
      json: {
        error:
          'Only workspace owners and admins can add projects to a workspace.',
      },
    });

    const asOwner = await callAsUser(user('owner'), 'create_project', {
      name: 'Team site',
      types: ['website'],
      domain: 'https://team.example',
      organizationId: `${RUN}-team`,
    });
    expect(asOwner.isError).toBe(false);
    expect(asOwner.json.organizationId).toBe(`${RUN}-team`);

    const overLimit = await callAsUser(user('owner'), 'create_project', {
      name: 'Team docs',
      types: ['website'],
      domain: 'https://docs.team.example',
      organizationId: `${RUN}-team`,
    });
    expect(overLimit).toMatchObject({
      isError: true,
      json: {
        error:
          'This workspace is on the free plan, which includes one project, and it already has one.',
        plansUrl: PLANS_URL,
      },
    });
  });

  test('an admin may add a project to a workspace they do not own', async () => {
    const ivy = user('ivy');
    const answer = await callAsUser(ivy, 'create_project', {
      name: 'Ivy site',
      types: ['website'],
      domain: 'https://ivy.example',
      organizationId: `${RUN}-admins`,
    });
    expect(answer.isError).toBe(false);
    expect(answer.json).toMatchObject({
      organizationId: `${RUN}-admins`,
      eventsAccepted: true,
    });
    expect(await ownedOrganizations(ivy)).toHaveLength(0);
  });

  test('a workspace whose events are refused says so, with the plans page', async () => {
    for (const organizationId of [`${RUN}-winding`, `${RUN}-exceeded`]) {
      const answer = await callAsUser(user('kim'), 'create_project', {
        name: 'Kim backend',
        types: ['backend'],
        organizationId,
      });
      expect({ organizationId, ...answer }).toMatchObject({
        organizationId,
        isError: false,
        json: {
          organizationId,
          eventsAccepted: false,
          plansUrl: PLANS_URL,
        },
      });
    }
  });

  test('two calls at once create one workspace', async () => {
    const cy = user('cy');
    const answers = await Promise.all(
      ['one', 'two'].map((label) =>
        callAsUser(cy, 'create_project', {
          name: `${RUN} Cy ${label}`,
          types: ['website'],
          domain: 'https://cy.example',
        })
      )
    );
    expect(answers.filter((answer) => !answer.isError)).toHaveLength(1);
    expect(answers.find((answer) => answer.isError)?.json).toEqual({
      error:
        'Another project is being created for your account; retry in a few seconds.',
    });
    expect(await ownedOrganizations(cy)).toHaveLength(1);
  });

  test('validates its input', async () => {
    const dee = user('dee');
    const invalid: Record<string, unknown>[] = [
      { name: 'ab', types: ['backend'] },
      { name: 'x'.repeat(65), types: ['backend'] },
      { name: 'Dee app', types: [] },
      { name: 'Dee site', types: ['website'], domain: 'ftp://dee.example' },
      {
        name: 'Dee site',
        types: ['website'],
        domain: 'https://dee.example',
        allowedOrigins: Array.from(
          { length: 11 },
          (_, i) => `https://${i}.example`
        ),
      },
      // Empty would make onboarding store `*` for a website.
      {
        name: 'Dee site',
        types: ['website'],
        domain: 'https://dee.example',
        allowedOrigins: [],
      },
    ];
    for (const args of invalid) {
      const answer = await callAsUser(dee, 'create_project', args);
      expect({ args, isError: answer.isError }).toEqual({
        args,
        isError: true,
      });
    }
    expect(
      await callAsUser(dee, 'create_project', {
        name: 'Dee site',
        types: ['website'],
      })
    ).toMatchObject({
      isError: true,
      json: { error: 'domain is required for a website project.' },
    });
    expect(
      await callAsUser(dee, 'create_project', {
        name: 'Dee site',
        types: ['website'],
        domain: 'https://dee.example',
        organizationId: `${RUN}-team`,
        workspaceName: 'Dee two',
      })
    ).toMatchObject({
      isError: true,
      json: { error: 'Pass organizationId or workspaceName, not both.' },
    });
    expect(await ownedOrganizations(dee)).toHaveLength(0);
  });

  test('tags a new workspace with the assistant whose OAuth client asked', async () => {
    const cases = [
      [OAUTH_CLIENTS.claude.clientId, 'claude', 'Claude'],
      [OAUTH_CLIENTS.chatgpt.clientId, 'chatgpt', 'ChatGPT'],
      [OAUTH_CLIENTS.other.clientId, 'mcp', 'mcp'],
      [`${RUN}-unregistered`, 'mcp', 'mcp'],
    ] as const;
    for (const [
      index,
      [oauthClientId, utmSource, referrerName],
    ] of cases.entries()) {
      const userId = await createUser(`via-${index}`);
      const answer = await callTool(
        userContext(userId, oauthClientId),
        'create_project',
        { name: `${RUN} via ${index}`, types: ['backend'] }
      );
      const [organization] = await ownedOrganizations(userId);
      expect({
        oauthClientId,
        isError: answer.isError,
        attribution: organization?.attribution,
      }).toMatchObject({
        oauthClientId,
        isError: false,
        attribution: { utmSource, referrerName },
      });
    }
  });

  test('a stray projectId does not stop it', async () => {
    const scoped = await scopeToProject(deps, userContext('anyone'), {
      name: 'create_project',
      arguments: { projectId: 'not-a-project' },
    });
    expect(scoped).toMatchObject({ clientType: 'user', userId: 'anyone' });
  });
});

describe('list_projects for a user', () => {
  const team = `${RUN}-listed`;
  const teamSite = `${RUN}-listed-site`;

  beforeAll(async () => {
    const lee = await createUser('lee');
    const gil = await createUser('gil');
    const eve = await createUser('eve');
    const fay = await createUser('fay');
    await createOrganization(team, { ownerId: lee });
    await createProject(teamSite, team, {
      name: 'Team site',
      domain: 'https://team.example',
      cors: ['https://team.example'],
    });
    await createOrganization(`${RUN}-empty`, {
      ownerId: gil,
      members: [
        { userId: eve, role: 'admin' },
        { userId: fay, role: 'member' },
      ],
    });
  });

  test('reports plan, role, project limits and origins', async () => {
    const answer = await callAsUser(user('lee'), 'list_projects');
    expect(answer.isError).toBe(false);
    expect(answer.json.organizations).toEqual([
      {
        id: team,
        name: `${team} name`,
        plan: 'free',
        role: 'owner',
        // Free, and it already has its one project.
        canCreateProject: false,
      },
    ]);
    expect(answer.json.projects).toEqual([
      {
        id: teamSite,
        name: 'Team site',
        organizationId: team,
        domain: 'https://team.example',
        types: ['website'],
        allowedOrigins: ['https://team.example'],
        firstEventAt: null,
        access: 'write',
        dashboardUrl: `${DASHBOARD}/${team}/${teamSite}`,
      },
    ]);
    expect(answer.json.newWorkspaceIncludesFreePlan).toBe(false);
    // It has a project already: what is missing is the data.
    expect(answer.json.nextStep).toContain('get_install_snippet');
    expect(answer.json.nextStep).not.toContain('create_project');
    expect(answer.json).not.toHaveProperty('sampleProject');
    expect(answer.json.plansUrl).toBe(PLANS_URL);
  });

  test('an admin of an empty workspace can create; a member never can', async () => {
    const asAdmin = await callAsUser(user('eve'), 'list_projects');
    expect(asAdmin.json.organizations).toMatchObject([
      { id: `${RUN}-empty`, role: 'admin', canCreateProject: true },
    ]);
    expect(asAdmin.json.newWorkspaceIncludesFreePlan).toBe(true);
    expect(asAdmin.json.nextStep).toContain('create_project');
    const asMember = await callAsUser(user('fay'), 'list_projects');
    expect(asMember.json.organizations).toMatchObject([
      { id: `${RUN}-empty`, role: 'member', canCreateProject: false },
    ]);
    expect(asMember.json).not.toHaveProperty('nextStep');
  });
});

describe('get_install_snippet', () => {
  const site = `${RUN}-snippets-site`;
  const spent = `${RUN}-snippets-spent`;
  const snippet = (projectId: string, framework: string) =>
    callAsUser(user('sam'), 'get_install_snippet', { projectId, framework });

  beforeAll(async () => {
    const sam = await createUser('sam');
    await createOrganization(`${RUN}-snippets`, { ownerId: sam });
    await createProject(site, `${RUN}-snippets`);
    await createOrganization(spent, { ownerId: sam, eventsLimit: 0 });
    await createProject(`${spent}-site`, spent);
  });

  test('every /for guide it links exists, and rest links the docs', async () => {
    const tools = await listToolSchemas(userContext('anyone'));
    const frameworks: string[] =
      tools.get_install_snippet.properties.framework.enum;
    expect(frameworks.length).toBe(16);
    expect(frameworks).not.toContain('laravel');
    for (const framework of frameworks) {
      const url = installGuideUrl(
        framework as Parameters<typeof installGuideUrl>[0]
      );
      if (framework === 'rest') {
        expect(url).toBe('https://privytics.com/docs');
        continue;
      }
      const slug = url.replace('https://privytics.com/for/', '');
      expect({ framework, slug, exists: slug !== url }).toEqual({
        framework,
        slug,
        exists: true,
      });
      expect({
        framework,
        guide: await Bun.file(`${FOR_GUIDES_DIR}/${slug}.json`).exists(),
      }).toEqual({ framework, guide: true });
    }
    expect(installGuideUrl('html')).toBe(
      'https://privytics.com/for/script-tag'
    );
    expect(installGuideUrl('ios')).toBe('https://privytics.com/for/swift');
    expect(installGuideUrl('android')).toBe('https://privytics.com/for/kotlin');
  });

  test('preconfigures the write client and our ingestion URL', async () => {
    const client = await deps.db.client.findFirstOrThrow({
      where: { projectId: site, type: 'write' },
    });

    const html = await snippet(site, 'html');
    expect(html.isError).toBe(false);
    expect(html.json).toMatchObject({
      framework: 'html',
      clientId: client.id,
      apiUrl: API,
      usesSecret: false,
      envVars: [],
      guideUrl: 'https://privytics.com/for/script-tag',
      allowedOrigins: ['https://example.com'],
      eventsAccepted: true,
    });
    const htmlCode = html.json.snippets.map((s: { code: string }) => s.code);
    expect(htmlCode.join('\n')).toContain(`clientId: '${client.id}'`);
    expect(htmlCode.join('\n')).toContain(`apiUrl: '${API}'`);
    expect(htmlCode.join('\n')).not.toContain('openpanel.dev');

    const node = await snippet(site, 'node');
    expect(node.json).toMatchObject({
      usesSecret: true,
      envVars: [],
      guideUrl: 'https://privytics.com/for/node',
    });
    expect(node.json.secretHint).toContain(`/${site}/settings/clients`);
    expect(html.json.secretHint).toBeUndefined();
  });

  test('names env vars only for the snippets that read them', async () => {
    const readFromEnv = [
      'OPENPANEL_TRACK_URL',
      'OPENPANEL_CLIENT_ID',
      'OPENPANEL_CLIENT_SECRET',
    ];
    const tools = await listToolSchemas(userContext('anyone'));
    const frameworks: string[] =
      tools.get_install_snippet.properties.framework.enum;
    for (const framework of frameworks) {
      const { json } = await snippet(site, framework);
      const readsEnv = framework === 'rust' || framework === 'ruby';
      expect({ framework, envVars: json.envVars }).toEqual({
        framework,
        envVars: readsEnv ? readFromEnv : [],
      });
    }
  });

  test('a workspace without allowance gets the plans page', async () => {
    const answer = await snippet(`${spent}-site`, 'python');
    expect(answer.json).toMatchObject({
      eventsAccepted: false,
      plansUrl: PLANS_URL,
    });
  });
});

async function listToolSchemas(context: McpAuthContext) {
  const server = createMcpServer({ context, deps, services, dbJsonNull: null });
  const client = new Client({ name: 'setup-test', version: '0' });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    const { tools } = await client.listTools();
    return Object.fromEntries(tools.map((t) => [t.name, t.inputSchema])) as any;
  } finally {
    await client.close();
    await server.close();
  }
}

describe('check_events', () => {
  const HOUR_MINUTES = 60;
  const THREE_DAYS_MINUTES = 3 * 24 * 60;

  beforeAll(async () => {
    const owner = await createUser('checker');
    await createUser('stranger');
    await createOrganization(`${RUN}-ok`, { ownerId: owner });
    await createProject(`${RUN}-receiving`, `${RUN}-ok`);
    await createProject(`${RUN}-quiet`, `${RUN}-ok`, {
      firstEventAt: new Date(Date.now() - THREE_DAYS_MINUTES * 60_000),
    });
    await createProject(`${RUN}-new`, `${RUN}-ok`);
    await createOrganization(`${RUN}-spent`, {
      ownerId: owner,
      eventsLimit: 0,
    });
    await createProject(`${RUN}-spent-site`, `${RUN}-spent`);
    await createOrganization(`${RUN}-wound`, {
      ownerId: owner,
      windDownStep: 'blocked',
    });
    await createProject(`${RUN}-wound-site`, `${RUN}-wound`);
    await insertEvent(`${RUN}-receiving`, HOUR_MINUTES);
    // Older than 24 hours; a day-wide date filter would still include it.
    await insertEvent(`${RUN}-quiet`, 25 * HOUR_MINUTES);
    await insertEvent(`${RUN}-wound-site`, HOUR_MINUTES);
  });

  const check = (projectId: string) =>
    callAsUser(user('checker'), 'check_events', { projectId });

  test('receiving: recent events, origins and links', async () => {
    const answer = await check(`${RUN}-receiving`);
    expect(answer.isError).toBe(false);
    expect(answer.json).toMatchObject({
      status: 'receiving',
      firstEventAt: null,
      allowedOrigins: ['https://example.com'],
      dashboardUrl: `${DASHBOARD}/${RUN}-ok/${RUN}-receiving`,
      settingsUrl: `${DASHBOARD}/${RUN}-ok/${RUN}-receiving/settings/details`,
    });
    expect(answer.json.latestEvents).toEqual({
      columns: ['name', 'origin', 'sdk_name', 'created_at'],
      rows: [['screen_view', 'https://example.com', 'web', expect.any(String)]],
    });
    expect(answer.json.detail).toStartWith(
      'Events arrived in the last 24 hours'
    );
    expect(answer.json.plansUrl).toBeUndefined();
  });

  test('no_recent_events: events before, none in 24 hours', async () => {
    const answer = await check(`${RUN}-quiet`);
    expect(answer.json).toMatchObject({
      status: 'no_recent_events',
      firstEventAt: expect.any(String),
      latestEvents: { rows: [] },
    });
  });

  test('none_yet: nothing has arrived', async () => {
    const answer = await check(`${RUN}-new`);
    expect(answer.json).toMatchObject({
      status: 'none_yet',
      firstEventAt: null,
    });
  });

  test('blocked_free_limit: explains the dropped 202 and links the plans', async () => {
    const answer = await check(`${RUN}-spent-site`);
    expect(answer.json).toMatchObject({
      status: 'blocked_free_limit',
      plansUrl: PLANS_URL,
    });
    expect(answer.json.detail).toContain('202 {"blocked":true}');
    expect(answer.json.detail).toContain(PLANS_URL);
    expect(answer.text).not.toContain('/billing');
  });

  test('blocked_wind_down wins over recent events', async () => {
    const answer = await check(`${RUN}-wound-site`);
    expect(answer.json).toMatchObject({
      status: 'blocked_wind_down',
      plansUrl: PLANS_URL,
    });
    expect(answer.json.detail).toContain('202 {"blocked":true}');
  });

  test('a project the user cannot open is refused before the tool runs', async () => {
    expect(
      await callAsUser(user('stranger'), 'check_events', {
        projectId: `${RUN}-receiving`,
      })
    ).toMatchObject({
      isError: true,
      text: 'Project not found or you do not have access to it.',
    });
  });

  test('a user with several projects must name one, for this tool and get_install_snippet', async () => {
    const required = expect.stringContaining(
      `projectId is required, because you can open 5 projects: ${RUN}-`
    );
    expect(await callAsUser(user('checker'), 'check_events')).toMatchObject({
      isError: true,
      text: required,
    });
    expect(
      await callAsUser(user('checker'), 'get_install_snippet', {
        framework: 'html',
      })
    ).toMatchObject({ isError: true, text: required });
  });

  test('a root client reads its own projects only', async () => {
    const root = (organizationId: string): McpAuthContext => ({
      clientType: 'root',
      organizationId,
      projectId: null,
      canWrite: true,
    });
    const args = { projectId: `${RUN}-receiving` };
    expect(
      (await callTool(root(`${RUN}-ok`), 'check_events', args)).json
    ).toMatchObject({ status: 'receiving' });
    expect(
      await callTool(root(`${RUN}-spent`), 'check_events', args)
    ).toMatchObject({
      isError: true,
      text: 'Error: Project not found or does not belong to your organization',
    });
  });
});
