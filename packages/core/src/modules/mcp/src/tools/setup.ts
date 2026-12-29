// Privytics: onboarding from an assistant. Create a project, install the SDK,
// see the first events. Billing is untouched: projects are created through
// `createOnboardingProject`, which applies the free-plan rules.

import { randomUUID } from 'node:crypto';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { FREE_TIER_EVENTS_LIMIT } from '@openpanel/payments/prices';
import { stripTrailingSlash } from '@openpanel/shared';
import {
  getInstallSnippets,
  type InstallSnippet,
  type SnippetFramework,
  selfHostedScriptUrl,
  usesClientSecret,
} from '@openpanel/shared/install-snippets';
import { z } from 'zod';
import { defineRedisScript } from '../../../../buffers/redis-script';
import type { CoreConfig } from '../../../../config';
import { TRPCForbiddenError } from '../../../../rpc/errors';
import type { ServiceDeps } from '../../../../services';
import { formatClickhouseDate } from '../../../../shared/ch-dates';
import { assistantSource } from '../../../auth/auth.constants';
import { queryEventsCore } from '../../../event/event.service';
import {
  isFreeTierBlocked,
  isIngestionWoundDown,
} from '../../../ingest/ingest.service';
import { defaultAllowedOrigins } from '../../../onboarding/onboarding.constants';
import { createOnboardingProject } from '../../../onboarding/onboarding.service';
import {
  FREE_PLAN_PROJECT_LIMIT_MESSAGE,
  getProjectActivationStatus,
} from '../../../project/project.service';
import type { McpAuthContext } from '../auth';
import { dashboardBaseUrl } from './dashboard-links';
import {
  type McpToolDeps,
  projectIdSchema,
  resolveProjectId,
  ToolRefusal,
  table,
  withErrorHandling,
} from './shared';

const SITE_URL = 'https://privytics.com';
/** Informational only: assistant directories refuse checkout and upgrade links. */
export const PLANS_URL = `${SITE_URL}/#pricing`;
const DEFAULT_API_URL = 'https://api.privytics.com';
const LOCAL_ORIGINS_NOTE =
  'An entry for localhost also covers 127.0.0.1, private network addresses and .localhost, .test and .local names.';

export const INSTALL_STEPS =
  'get_install_snippet returns the code for the framework of the site or app, and check_events confirms that events arrive.';
/** A self-hosted API_URL with a path is not known here; never our cloud's. */
const UNKNOWN_API_URL = '<your API_URL>';

const PROJECT_TYPES = ['website', 'app', 'backend'] as const;
const NAME_MIN_LENGTH = 3;
const NAME_MAX_LENGTH = 64;
const MAX_ALLOWED_ORIGINS = 10;
/** Parallel calls would each create a workspace with its own free allowance. */
const CREATE_PROJECT_LOCK_TTL_MS = 30_000;
const LOCK_HELD =
  'Another project is being created for your account; retry in a few seconds.';
const NOT_WORKSPACE_ADMIN =
  'Only workspace owners and admins can add projects to a workspace.';
const PROJECT_LIMIT_REACHED =
  'This workspace is on the free plan, which includes one project, and it already has one.';

const RECENT_EVENTS_LIMIT = 5;
const DAY_MS = 86_400_000;
const LATEST_EVENT_COLUMNS = [
  'name',
  'origin',
  'sdk_name',
  'created_at',
] as const;
/** `NAME=value` lines of a snippet: the env vars its SDK reads at startup. */
const ENV_VAR_LINE = /^([A-Z][A-Z0-9_]*)=/gm;

const releaseLockScript = defineRedisScript(`
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`);

/** `type` as `@openpanel/sdk-info` declares it; core cannot import that package. */
const FRAMEWORK_TYPES = {
  html: ['website'],
  react: ['website'],
  vue: ['website'],
  remix: ['website'],
  nextjs: ['website'],
  nuxt: ['website'],
  astro: ['website'],
  rest: ['backend', 'app', 'website'],
  'react-native': ['app'],
  node: ['backend'],
  express: ['backend'],
  python: ['backend'],
  rust: ['backend'],
  ruby: ['backend'],
  ios: ['app'],
  android: ['app'],
} satisfies Record<string, SnippetFramework['type']>;
type FrameworkKey = keyof typeof FRAMEWORK_TYPES;
const FRAMEWORK_KEYS = Object.keys(FRAMEWORK_TYPES) as [
  FrameworkKey,
  ...FrameworkKey[],
];

/** Guides under `/for/` named after the language rather than the key. */
const GUIDE_SLUGS: Partial<Record<FrameworkKey, string>> = {
  html: 'script-tag',
  ios: 'swift',
  android: 'kotlin',
};

type IngestionStatus = 'accepting' | 'blocked_free_limit' | 'blocked_wind_down';

type UserContext = Extract<McpAuthContext, { clientType: 'user' }>;

/** An expected refusal: answered as `isError` without an error log. */
interface Refusal {
  error: string;
}

export function projectDashboardUrl(
  config: CoreConfig,
  organizationId: string,
  projectId: string
): string {
  return `${dashboardBaseUrl(config)}/${organizationId}/${projectId}`;
}

export function installGuideUrl(framework: FrameworkKey): string {
  if (framework === 'rest') {
    return `${SITE_URL}/docs`;
  }
  return `${SITE_URL}/for/${GUIDE_SLUGS[framework] ?? framework}`;
}

/**
 * What ingestion would answer for this project right now, from the same
 * checks `/track` runs. Both fail open, as ingestion does.
 */
async function ingestionStatus(
  deps: ServiceDeps,
  projectId: string
): Promise<IngestionStatus> {
  const request = {
    projectId,
    selfHosted: deps.config.selfHosted,
    logger: deps.logger,
  };
  const [woundDown, freeTierBlock] = await Promise.all([
    isIngestionWoundDown(deps, request),
    isFreeTierBlocked(deps, { ...request, type: 'track' }),
  ]);
  if (woundDown) {
    return 'blocked_wind_down';
  }
  return freeTierBlock === 'free_limit' ? 'blocked_free_limit' : 'accepting';
}

// Assistant directories refuse tools that return secrets, so the secret only
// ever comes from the dashboard.
function newProjectSecretHint(projectUrl: string): string {
  return `No tool returns a client secret, so nobody can see the secret of this project's client (clientId). For an app or server SDK, create a write client at ${projectUrl}/settings/clients, where the dashboard shows its secret once, and use that client's id and secret in place of clientId, in the install snippets too. Keep the secret in an environment variable, never in source control.`;
}

function installSecretHint(projectUrl: string): string {
  return `The client secret is shown only once, in the dashboard, when a client is created; no tool returns it. If you do not have it, create a write client at ${projectUrl}/settings/clients and put that client's id and secret in place of the clientId in these snippets. Keep the secret in an environment variable, never in source control.`;
}

function envVarsOf(snippets: InstallSnippet[]): string[] {
  return snippets.flatMap((snippet) =>
    [...snippet.code.matchAll(ENV_VAR_LINE)].map((match) => match[1] ?? '')
  );
}

function pluralizeWorkspaces(count: number): string {
  return count === 1 ? '1 workspace' : `${count} workspaces`;
}

/** Where the project goes: an existing workspace, or the name of a new one. */
async function targetWorkspace(
  { deps, services }: McpToolDeps,
  userId: string,
  input: { name: string; organizationId?: string; workspaceName?: string }
): Promise<{ organizationId: string } | { organization: string } | Refusal> {
  const { organizationId, workspaceName } = input;
  if (organizationId && workspaceName) {
    return { error: 'Pass organizationId or workspaceName, not both.' };
  }
  if (organizationId) {
    try {
      await services.auth.requireOrganizationAdmin({
        userId,
        organizationId,
        message: NOT_WORKSPACE_ADMIN,
      });
    } catch (err) {
      if (err instanceof TRPCForbiddenError) {
        return { error: err.message };
      }
      throw err;
    }
    return { organizationId };
  }
  if (workspaceName) {
    return { organization: workspaceName };
  }
  const memberships = await deps.db.member.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
    select: { organization: { select: { id: true, name: true } } },
  });
  if (memberships.length === 0) {
    return { organization: input.name };
  }
  const listed = memberships
    .map(({ organization }) => `${organization.id} (${organization.name})`)
    .join(', ');
  // Not thrown: workspace names are personal data and must stay out of the error log.
  return {
    error: `You belong to ${pluralizeWorkspaces(memberships.length)}: ${listed}. Pass organizationId, or workspaceName to create a new workspace.`,
  };
}

interface CreateProjectInput {
  name: string;
  types: (typeof PROJECT_TYPES)[number][];
  domain?: string;
  allowedOrigins?: string[];
  organizationId?: string;
  workspaceName?: string;
}

async function createProject(
  tools: McpToolDeps,
  { userId, oauthClientId }: UserContext,
  input: CreateProjectInput
) {
  const { deps } = tools;
  const { name, types, domain } = input;
  if (types.includes('website') && !domain) {
    return { error: 'domain is required for a website project.' };
  }
  const target = await targetWorkspace(tools, userId, input);
  if ('error' in target) {
    return target;
  }
  const cors =
    input.allowedOrigins ??
    (domain ? defaultAllowedOrigins(new URL(domain).origin) : []);
  const oauthClient = await deps.db.oauthClient.findUnique({
    where: { clientId: oauthClientId },
    select: { redirectUris: true },
  });

  let created: Awaited<ReturnType<typeof createOnboardingProject>>;
  try {
    created = await createOnboardingProject(
      deps,
      {
        ...target,
        attribution: {
          utmSource: assistantSource(oauthClient?.redirectUris ?? []),
        },
        project: name,
        domain: domain ?? null,
        cors,
        website: types.includes('website'),
        app: types.includes('app'),
        backend: types.includes('backend'),
      },
      userId
    );
  } catch (err) {
    const isProjectLimit =
      err instanceof TRPCForbiddenError &&
      err.message === FREE_PLAN_PROJECT_LIMIT_MESSAGE;
    if (isProjectLimit) {
      return { error: PROJECT_LIMIT_REACHED, plansUrl: PLANS_URL };
    }
    throw err;
  }

  const { projectId, organizationId } = created;
  if (projectId === null) {
    throw new Error('The new client has no project');
  }
  // `requiresPlan` comes from the row just written; the status reads a cache
  // that fails open.
  const accepting =
    !created.requiresPlan &&
    (await ingestionStatus(deps, projectId)) === 'accepting';
  const needsSecret = types.includes('app') || types.includes('backend');
  const dashboardUrl = projectDashboardUrl(
    deps.config,
    organizationId,
    projectId
  );
  return {
    projectId,
    organizationId,
    clientId: created.id,
    ...(needsSecret && { secretHint: newProjectSecretHint(dashboardUrl) }),
    allowedOrigins: cors.map((origin) => stripTrailingSlash(origin)),
    dashboardUrl,
    eventsAccepted: accepting,
    ...(accepting
      ? { nextStep: INSTALL_STEPS }
      : { plansUrl: PLANS_URL }),
  };
}

async function withCreateProjectLock<T>(
  { redis }: ServiceDeps,
  userId: string,
  fn: () => Promise<T>
): Promise<T | Refusal> {
  const key = `mcp:create-project:${userId}`;
  const holder = randomUUID();
  const acquired = await redis.set(
    key,
    holder,
    'PX',
    CREATE_PROJECT_LOCK_TTL_MS,
    'NX'
  );
  if (acquired !== 'OK') {
    return { error: LOCK_HELD };
  }
  try {
    return await fn();
  } finally {
    // The TTL frees it anyway; a failed release must not hide the created project.
    await releaseLockScript(redis, [key], [holder]).catch(() => undefined);
  }
}

function registerCreateProject(
  server: McpServer,
  tools: McpToolDeps,
  context: UserContext
) {
  const freeEvents = FREE_TIER_EVENTS_LIMIT.toLocaleString('en-US');
  server.tool(
    'create_project',
    `Creates a project in one of your Privytics workspaces and returns its client id, never a client secret: for an app or backend project it says where the dashboard creates one. Use it when the site or app has no project yet; list_projects shows the existing ones, and get_install_snippet returns the tracking code for the new one. If you pass workspaceName, or have no workspace yet, it creates a new workspace, whose owner gets our onboarding emails; only the first workspace you own includes the free plan (${freeEvents} events per month, one project). Fails if you are not an admin of the given workspace or its plan does not allow another project.`,
    {
      name: z
        .string()
        .trim()
        .min(NAME_MIN_LENGTH)
        .max(NAME_MAX_LENGTH)
        .describe('Project name'),
      types: z
        .array(z.enum(PROJECT_TYPES))
        .min(1)
        .describe('What the project tracks'),
      domain: z
        .url({ protocol: /^https?$/ })
        .optional()
        .describe(
          'Full URL of the site, such as https://example.com or http://localhost:3000. Required for a website.'
        ),
      allowedOrigins: z
        .array(z.string().trim().min(1))
        // An empty list would make onboarding store `*` for a website.
        .min(1)
        .max(MAX_ALLOWED_ORIGINS)
        .optional()
        .describe(
          `Browser origins whose events are accepted; events from any other are refused. ${LOCAL_ORIGINS_NOTE} Without it, the project accepts the domain's origin and localhost or, for a site that only runs locally, any origin, so that it keeps counting once it is published. Needed only for a site with several domains.`
        ),
      organizationId: z
        .string()
        .optional()
        .describe('Workspace to add the project to, as returned by list_projects. If you already belong to one, pass either this or workspaceName.'),
      workspaceName: z
        .string()
        .trim()
        .min(NAME_MIN_LENGTH)
        .max(NAME_MAX_LENGTH)
        .optional()
        .describe('Name of a new workspace to create for the project'),
    },
    async (input) =>
      withErrorHandling(tools.deps, () =>
        withCreateProjectLock(tools.deps, context.userId, () =>
          createProject(tools, context, input)
        )
      )
  );
}

function registerInstallSnippet(server: McpServer, tools: McpToolDeps) {
  const { context, deps } = tools;
  server.tool(
    'get_install_snippet',
    "Returns install code for one framework, already filled in with the project's client id and the ingestion URL, plus the names of the environment variables the code reads, the accepted browser origins and a setup guide link. Use it to add tracking to an existing project; create_project makes a new one, and check_events shows whether events arrive afterwards. It only returns text and installs nothing. It never returns a client secret: when the framework needs one, the answer says where the dashboard creates it. Fails if the project has no client for sending events.",
    {
      projectId: projectIdSchema(context),
      framework: z.enum(FRAMEWORK_KEYS).describe('Framework or platform'),
    },
    async ({ projectId: inputProjectId, framework }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const [project, client, status] = await Promise.all([
          deps.db.project.findUniqueOrThrow({
            where: { id: projectId },
            select: { organizationId: true, cors: true },
          }),
          deps.db.client.findFirst({
            where: { projectId, type: 'write' },
            orderBy: { createdAt: 'asc' },
            select: { id: true },
          }),
          ingestionStatus(deps, projectId),
        ]);
        const projectUrl = projectDashboardUrl(
          deps.config,
          project.organizationId,
          projectId
        );
        if (!client) {
          throw new ToolRefusal(
            `The project has no client for sending events. Clients: ${projectUrl}/settings/clients`
          );
        }
        const apiUrl =
          deps.config.apiPublicUrl ??
          (deps.config.selfHosted
            ? (deps.config.apiUrl ?? UNKNOWN_API_URL)
            : DEFAULT_API_URL);
        const target = { key: framework, type: FRAMEWORK_TYPES[framework] };
        const snippets = getInstallSnippets(target, {
          clientId: client.id,
          clientSecret: null,
          apiUrl,
          scriptUrl: deps.config.selfHosted
            ? selfHostedScriptUrl(dashboardBaseUrl(deps.config))
            : undefined,
        });
        const usesSecret = usesClientSecret(target);
        const accepting = status === 'accepting';
        return {
          framework,
          clientId: client.id,
          apiUrl,
          snippets,
          usesSecret,
          envVars: envVarsOf(snippets),
          ...(usesSecret && { secretHint: installSecretHint(projectUrl) }),
          guideUrl: installGuideUrl(framework),
          allowedOrigins: project.cors,
          eventsAccepted: accepting,
          ...(!accepting && { plansUrl: PLANS_URL }),
        };
      })
  );
}

type EventsStatus =
  | 'receiving'
  | 'no_recent_events'
  | 'none_yet'
  | Exclude<IngestionStatus, 'accepting'>;

const BLOCKED_DETAIL: Record<Exclude<IngestionStatus, 'accepting'>, string> = {
  blocked_free_limit:
    'The workspace has no event allowance left this month on its plan.',
  blocked_wind_down: 'Event ingestion is suspended for this workspace.',
};

function eventsDetail(
  status: EventsStatus,
  latestEventAt: string | undefined
): string {
  switch (status) {
    case 'receiving':
      return `Events arrived in the last 24 hours; the latest at ${latestEventAt} UTC.`;
    case 'no_recent_events':
      return 'The project has received events before, but none in the last 24 hours.';
    case 'none_yet':
      return `No events have arrived yet. Browser events are accepted only from the allowed origins. ${LOCAL_ORIGINS_NOTE} App and server SDKs send the client secret. Visits from automated or headless browsers count only on localhost and 127.0.0.1.`;
    default:
      return `${BLOCKED_DETAIL[status]} Ingestion answers 202 {"blocked":true}, so the SDK reports success while the event is dropped. Plans: ${PLANS_URL}`;
  }
}

function registerCheckEvents(server: McpServer, tools: McpToolDeps) {
  const { context, deps } = tools;
  server.tool(
    'check_events',
    'Tells whether a project is receiving events: a status with an explanation, the date of the first event when known, the five latest events from the last 24 hours and the browser origins it accepts. Use it after installing an SDK or when data looks missing. The status is receiving, no_recent_events, none_yet, blocked_free_limit (the workspace has no event allowance left) or blocked_wind_down (ingestion suspended). To search or filter events use query_events, and for traffic figures use get_analytics_overview.',
    { projectId: projectIdSchema(context) },
    async ({ projectId: inputProjectId }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const [activation, ingestion, events, project] = await Promise.all([
          getProjectActivationStatus(deps, projectId),
          ingestionStatus(deps, projectId),
          queryEventsCore(deps, {
            projectId,
            startDate: formatClickhouseDate(new Date(Date.now() - DAY_MS)),
            limit: RECENT_EVENTS_LIMIT,
          }),
          deps.db.project.findUniqueOrThrow({
            where: { id: projectId },
            select: { organizationId: true, cors: true },
          }),
        ]);

        let status: EventsStatus = 'none_yet';
        if (ingestion !== 'accepting') {
          status = ingestion;
        } else if (events.length > 0) {
          status = 'receiving';
        } else if (activation.hasFirstEvent) {
          status = 'no_recent_events';
        }

        const { organizationId } = project;
        const projectUrl = projectDashboardUrl(
          deps.config,
          organizationId,
          projectId
        );
        const isBlocked = ingestion !== 'accepting';
        const { columns, rows } = table(events, {
          limit: RECENT_EVENTS_LIMIT,
          columns: LATEST_EVENT_COLUMNS,
        });
        return {
          status,
          firstEventAt: activation.firstEventAt?.toISOString() ?? null,
          latestEvents: { columns, rows },
          allowedOrigins: project.cors,
          detail: eventsDetail(status, events[0]?.created_at),
          dashboardUrl: projectUrl,
          settingsUrl: `${projectUrl}/settings/details`,
          ...(isBlocked && { plansUrl: PLANS_URL }),
        };
      })
  );
}

/**
 * `create_project` is for an OAuth user only: an old client token belongs to
 * one organization and has no user to own a new workspace.
 */
export function registerSetupTools(
  server: McpServer,
  tools: McpToolDeps
): void {
  const { context } = tools;
  if (context.clientType === 'user') {
    registerCreateProject(server, tools, context);
  }
  registerInstallSnippet(server, tools);
  registerCheckEvents(server, tools);
}
