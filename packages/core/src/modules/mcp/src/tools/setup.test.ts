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
import { FREE_PLAN_PROJECT_LIMIT_MESSAGE } from '../../../project/project.service';
import type { McpAuthContext } from '../auth';

const PREFIX = 'mcp-setup-test';
const RUN = `${PREFIX}-${randomUUID().slice(0, 8)}`;
const DASHBOARD = 'https://dash.test';
const API = 'https://api.test';
const BOOTSTRAP_TIMEOUT_MS = 30_000;
const FOR_GUIDES_DIR = `${import.meta.dir}/../../../../../../../apps/public/content/for`;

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

function userContext(userId: string): UserContext {
  return {
    clientType: 'user',
    userId,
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
    windDownStep,
  }: {
    ownerId: string;
    members?: { userId: string; role: string }[];
    eventsLimit?: number;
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
  data: { firstEventAt?: Date; cors?: string[] } = {}
) {
  await deps.db.project.create({
    data: {
      id,
      name: id,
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
}, BOOTSTRAP_TIMEOUT_MS);

afterAll(async () => {
  await cleanUp();
  for (const projectId of eventProjects) {
    await fixtures.teardownFixtures(projectId);
  }
  process.env.SELF_HOSTED = selfHostedEnv;
});

describe('create_project', () => {
  test('a user without a workspace gets their first one, with the free plan', async () => {
    const ada = await createUser('ada');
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
    // Explicit, never the `*` onboarding gives a website without origins.
    expect(organization?.projects[0]?.cors).toEqual(['http://localhost:3000']);
    expect(answer.json).toEqual({
      projectId: organization?.projects[0]?.id,
      organizationId: organization?.id,
      clientId: expect.any(String),
      allowedOrigins: ['http://localhost:3000'],
      dashboardUrl: `${DASHBOARD}/${organization?.id}/${organization?.projects[0]?.id}`,
      eventsAccepted: true,
    });
    expect(answer.text).not.toContain('mcpToken');
  });

  test('with workspaces and no target, it lists them', async () => {
    const answer = await callAsUser(user('ada'), 'create_project', {
      name: 'Another site',
      types: ['website'],
      domain: 'https://ada.example',
    });
    const [organization] = await ownedOrganizations(user('ada'));
    expect(answer).toMatchObject({
      isError: true,
      json: {
        error: `You belong to 1 workspace: ${organization?.id} (${organization?.name}). Pass organizationId, or workspaceName to create a new workspace.`,
      },
    });
  });

  test('a second owned workspace has no free events and says so', async () => {
    const answer = await callAsUser(user('ada'), 'create_project', {
      name: 'Ada backend',
      types: ['backend'],
      workspaceName: `${RUN} Ada second`,
    });
    const organizations = await ownedOrganizations(user('ada'));
    expect(organizations).toHaveLength(2);
    expect(organizations[1]?.subscriptionPeriodEventsLimit).toBe(0);
    expect(answer.isError).toBe(false);
    expect(answer.json).toMatchObject({
      organizationId: organizations[1]?.id,
      clientSecret: expect.any(String),
      clientSecretNote:
        'Shown only once. Store it in an env var, never commit it.',
      // A backend has no browser origin to allow.
      allowedOrigins: [],
      eventsAccepted: false,
      billingUrl: `${DASHBOARD}/${organizations[1]?.id}/billing`,
    });
    expect(organizations[1]?.projects[0]?.cors).toEqual([]);
  });

  test('an invited member who owns nothing gets the free plan on a new workspace', async () => {
    const owner = await createUser('owner');
    const bea = await createUser('bea');
    await createOrganization(`${RUN}-team`, {
      ownerId: owner,
      members: [{ userId: bea, role: 'member' }],
    });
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
        error: FREE_PLAN_PROJECT_LIMIT_MESSAGE,
        billingUrl: `${DASHBOARD}/${RUN}-team/billing`,
      },
    });
  });

  test('an admin may add a project to a workspace they do not own', async () => {
    const hal = await createUser('hal');
    const ivy = await createUser('ivy');
    await createOrganization(`${RUN}-admins`, {
      ownerId: hal,
      members: [{ userId: ivy, role: 'admin' }],
    });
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

  test('two calls at once create one workspace', async () => {
    const cy = await createUser('cy');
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
    const dee = await createUser('dee');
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

  test('a stray projectId does not stop it', async () => {
    const scoped = await scopeToProject(deps, userContext('anyone'), {
      name: 'create_project',
      arguments: { projectId: 'not-a-project' },
    });
    expect(scoped).toMatchObject({ clientType: 'user', userId: 'anyone' });
  });
});

describe('list_projects for a user', () => {
  test('reports plan, role, project limits and origins', async () => {
    const answer = await callAsUser(user('owner'), 'list_projects');
    expect(answer.isError).toBe(false);
    const team = `${RUN}-team`;
    expect(answer.json.organizations).toEqual([
      {
        id: team,
        name: `${team} name`,
        plan: 'free',
        role: 'owner',
        // Free, and it already has its one project.
        canCreateProject: false,
        billingUrl: `${DASHBOARD}/${team}/billing`,
      },
    ]);
    const [project] = answer.json.projects;
    expect(project).toEqual({
      id: expect.any(String),
      name: 'Team site',
      organizationId: team,
      domain: 'https://team.example',
      types: ['website'],
      allowedOrigins: ['https://team.example'],
      firstEventAt: null,
      access: 'write',
      dashboardUrl: `${DASHBOARD}/${team}/${project.id}`,
    });
    expect(answer.json.newWorkspaceIncludesFreePlan).toBe(false);
  });

  test('an admin of an empty workspace can create; a member never can', async () => {
    const eve = await createUser('eve');
    const fay = await createUser('fay');
    await createOrganization(`${RUN}-empty`, {
      ownerId: user('owner'),
      members: [
        { userId: eve, role: 'admin' },
        { userId: fay, role: 'member' },
      ],
    });
    const asAdmin = await callAsUser(eve, 'list_projects');
    expect(asAdmin.json.organizations).toMatchObject([
      { id: `${RUN}-empty`, role: 'admin', canCreateProject: true },
    ]);
    expect(asAdmin.json.newWorkspaceIncludesFreePlan).toBe(true);
    const asMember = await callAsUser(fay, 'list_projects');
    expect(asMember.json.organizations).toMatchObject([
      { id: `${RUN}-empty`, role: 'member', canCreateProject: false },
    ]);
  });
});

describe('get_install_snippet', () => {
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
    const answer = await callAsUser(user('owner'), 'list_projects');
    const projectId = answer.json.projects[0].id;
    const client = await deps.db.client.findFirstOrThrow({
      where: { projectId, type: 'write' },
    });

    const html = await callAsUser(user('owner'), 'get_install_snippet', {
      projectId,
      framework: 'html',
    });
    expect(html.isError).toBe(false);
    expect(html.json).toMatchObject({
      framework: 'html',
      clientId: client.id,
      apiUrl: API,
      usesSecret: false,
      envVars: [],
      guideUrl: 'https://privytics.com/for/script-tag',
      allowedOrigins: ['https://team.example'],
      eventsAccepted: true,
    });
    const htmlCode = html.json.snippets.map((s: { code: string }) => s.code);
    expect(htmlCode.join('\n')).toContain(`clientId: '${client.id}'`);
    expect(htmlCode.join('\n')).toContain(`apiUrl: '${API}'`);
    expect(htmlCode.join('\n')).not.toContain('openpanel.dev');

    const node = await callAsUser(user('owner'), 'get_install_snippet', {
      projectId,
      framework: 'node',
    });
    expect(node.json).toMatchObject({
      usesSecret: true,
      envVars: ['OPENPANEL_CLIENT_SECRET'],
      guideUrl: 'https://privytics.com/for/node',
    });
    const rust = await callAsUser(user('owner'), 'get_install_snippet', {
      projectId,
      framework: 'rust',
    });
    expect(rust.json.envVars).toEqual([
      'OPENPANEL_TRACK_URL',
      'OPENPANEL_CLIENT_ID',
      'OPENPANEL_CLIENT_SECRET',
    ]);
  });

  test('a workspace without allowance gets the billing URL', async () => {
    const [, second] = await ownedOrganizations(user('ada'));
    const answer = await callAsUser(user('ada'), 'get_install_snippet', {
      projectId: second?.projects[0]?.id,
      framework: 'python',
    });
    expect(answer.json).toMatchObject({
      eventsAccepted: false,
      billingUrl: `${DASHBOARD}/${second?.id}/billing`,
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
    const owner = user('owner');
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
    callAsUser(user('owner'), 'check_events', { projectId });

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
    expect(answer.json.billingUrl).toBeUndefined();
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

  test('blocked_free_limit: explains the dropped 202 and links billing', async () => {
    const answer = await check(`${RUN}-spent-site`);
    expect(answer.json).toMatchObject({
      status: 'blocked_free_limit',
      billingUrl: `${DASHBOARD}/${RUN}-spent/billing`,
    });
    expect(answer.json.detail).toContain('202 {"blocked":true}');
    expect(answer.json.detail).toContain(`${DASHBOARD}/${RUN}-spent/billing`);
  });

  test('blocked_wind_down wins over recent events', async () => {
    const answer = await check(`${RUN}-wound-site`);
    expect(answer.json).toMatchObject({
      status: 'blocked_wind_down',
      billingUrl: `${DASHBOARD}/${RUN}-wound/billing`,
    });
    expect(answer.json.detail).toContain('202 {"blocked":true}');
  });

  test('a project the user cannot open is refused before the tool runs', async () => {
    const stranger = await createUser('stranger');
    expect(
      await callAsUser(stranger, 'check_events', {
        projectId: `${RUN}-receiving`,
      })
    ).toMatchObject({
      isError: true,
      text: 'Project not found or you do not have access to it.',
    });
  });

  test('a user must name the project, for this tool and get_install_snippet', async () => {
    const required =
      'projectId is required. list_projects returns the projects you can access.';
    expect(await callAsUser(user('owner'), 'check_events')).toMatchObject({
      isError: true,
      text: required,
    });
    expect(
      await callAsUser(user('owner'), 'get_install_snippet', {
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
      await callTool(root(`${RUN}-team`), 'check_events', args)
    ).toMatchObject({
      isError: true,
      text: 'Error: Project not found or does not belong to your organization',
    });
  });
});
