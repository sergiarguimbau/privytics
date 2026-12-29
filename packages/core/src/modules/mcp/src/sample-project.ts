// Privytics: someone who connects an assistant before having any data gets to
// ask about the shop of the public demo. Anyone can already see it there, so
// reading it needs no membership; nothing can be changed in it.

import type { ServiceDeps } from '../../../services';
import type { McpAuthContext } from './auth';
import { TOOL_ANNOTATIONS } from './tool-annotations';

type UserContext = Extract<McpAuthContext, { clientType: 'user' }>;

/** Read-only, but about sending data to a project of your own. */
const TOOLS_FOR_OWN_PROJECT: ReadonlySet<string> = new Set([
  'get_install_snippet',
  'check_events',
]);
const SAMPLE_IS_READ_ONLY =
  'The example shop can only be read: it takes no events and cannot be changed. That needs a project of your own; list_projects shows them.';

/** Goes before every answer about the shop, so nobody takes it for real data. */
export const SAMPLE_DATA_NOTE =
  "Example data: this shop, its visitors and its sales are made up. These are not the user's own figures.";

const QUESTIONS_TO_TRY = [
  'Where do the sales come from?',
  'At which step do people leave the checkout?',
  'Which products are viewed a lot but rarely bought?',
];

function isAvailableForSample(tool: unknown): boolean {
  return (
    typeof tool === 'string' &&
    Object.hasOwn(TOOL_ANNOTATIONS, tool) &&
    TOOL_ANNOTATIONS[tool]?.readOnlyHint === true &&
    !TOOLS_FOR_OWN_PROJECT.has(tool)
  );
}

function findSampleProject({ db, config }: ServiceDeps) {
  if (!config.sampleProject) {
    return null;
  }
  return db.project.findFirst({
    where: { id: config.sampleProject.id, deleteAt: null },
    select: { id: true, name: true, organizationId: true },
  });
}

/** The context to read the shop with, or the text of the refusal. */
export async function scopeToSample(
  deps: ServiceDeps,
  context: UserContext,
  tool: unknown
): Promise<UserContext | string | null> {
  const project = await findSampleProject(deps);
  if (!project) {
    return null;
  }
  if (!isAvailableForSample(tool)) {
    return SAMPLE_IS_READ_ONLY;
  }
  return {
    ...context,
    organizationId: project.organizationId,
    projectId: project.id,
    canWrite: false,
    isSample: true,
  };
}

/** What list_projects says about the shop. */
export async function describeSampleProject(deps: ServiceDeps) {
  const project = await findSampleProject(deps);
  if (!(project && deps.config.sampleProject)) {
    return null;
  }
  return {
    id: project.id,
    name: project.name,
    description:
      'An example online shop with made-up visits and sales. The tools that return analytics, dashboards and reports work with this id, so questions can be answered before there is any data of your own.',
    questionsToTry: QUESTIONS_TO_TRY,
    dashboardUrl: `${deps.config.sampleProject.dashboardUrl}/${project.organizationId}/${project.id}`,
  };
}

/** The same connections, with links that open the public demo. */
export function withSampleLinks(deps: ServiceDeps): ServiceDeps {
  const { sampleProject } = deps.config;
  if (!sampleProject) {
    return deps;
  }
  return {
    ...deps,
    config: { ...deps.config, dashboardUrl: sampleProject.dashboardUrl },
  };
}
