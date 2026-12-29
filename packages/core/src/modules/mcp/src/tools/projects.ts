import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceDeps } from '../../../../services';
import { canWriteProject } from '../../../../shared/access-lookups';
import {
  isOrganizationAdminRole,
  normalizeOrganizationRole,
} from '../../../organization/organization.constants';
import { countOwnedOrganizations } from '../../../organization/organization.service';
import { isFreeProjectLimitReached } from '../../../project/project.service';
import type { McpAuthContext } from '../auth';
import { describeSampleProject } from '../sample-project';
import { listUserAccess } from '../user-projects';
import { INSTALL_STEPS, PLANS_URL, projectDashboardUrl } from './setup';
import { type McpToolDeps, withErrorHandling } from './shared';

const DESCRIPTIONS: Record<McpAuthContext['clientType'], string> = {
  root: 'Lists the projects in your organization, most events first, with their id, name, domain, types and event count. The ids are the projectId the other tools ask for.',
  read: 'Returns the single project this client has access to.',
  user: 'Lists the workspaces you belong to and every project you can open, most events first. The ids are the projectId and organizationId the other tools ask for. Each project comes with its domain, your access (read or write), allowed origins, first event date and dashboard link; each workspace with its billing status, your role and whether you can add a project to it. To see whether a project is receiving events now, use check_events.',
};

// Someone who signed up while connecting an assistant lands here with nothing.
const NO_PROJECT_NEXT_STEP = `There is no project yet. create_project makes one from a name and an address; a site that is not online yet uses http://localhost and already counts its visits. ${INSTALL_STEPS}`;
const NO_DATA_NEXT_STEP = `No project has received data yet. ${INSTALL_STEPS}`;

function nextStep(projectCount: number, canCreateProject: boolean) {
  if (projectCount > 0) {
    return NO_DATA_NEXT_STEP;
  }
  // An invited member without access needs an admin, not a second workspace.
  return canCreateProject ? NO_PROJECT_NEXT_STEP : undefined;
}

/** Privytics: every project the user can open, across their workspaces. */
async function listUserProjects(deps: ServiceDeps, userId: string) {
  const [{ memberships, projects }, ownedOrganizations] = await Promise.all([
    listUserAccess(deps.db, userId),
    countOwnedOrganizations(deps, userId),
  ]);
  const organizations = await Promise.all(
    memberships.map(async ({ organization, role }) => {
      const memberRole = normalizeOrganizationRole(role);
      const canCreateProject =
        isOrganizationAdminRole(memberRole) &&
        !(await isFreeProjectLimitReached(deps, organization.id));
      return {
        id: organization.id,
        name: organization.name,
        plan: organization.subscriptionState,
        role: memberRole,
        canCreateProject,
      };
    })
  );
  const hasData = projects.some(
    ({ firstEventAt, eventsCount }) => firstEventAt !== null || eventsCount > 0
  );
  const sampleProject = hasData ? null : await describeSampleProject(deps);
  return {
    organizations,
    projects: projects.map(
      ({ cors, firstEventAt, eventsCount, access, ...project }) => ({
        ...project,
        allowedOrigins: cors,
        firstEventAt: firstEventAt?.toISOString() ?? null,
        access: canWriteProject(access) ? 'write' : 'read',
        dashboardUrl: projectDashboardUrl(
          deps.config,
          project.organizationId,
          project.id
        ),
      })
    ),
    ...(!hasData && {
      nextStep: nextStep(
        projects.length,
        organizations.length === 0 ||
          organizations.some((o) => o.canCreateProject)
      ),
    }),
    ...(sampleProject && { sampleProject }),
    newWorkspaceIncludesFreePlan: ownedOrganizations === 0,
    plansUrl: PLANS_URL,
  };
}

export function registerProjectTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool('list_projects', DESCRIPTIONS[context.clientType], {}, async () =>
    withErrorHandling(deps, async () => {
      const db = deps.db;

      if (context.clientType === 'user') {
        return listUserProjects(deps, context.userId);
      }

      if (context.clientType === 'root') {
        const projects = await db.project.findMany({
          where: { organizationId: context.organizationId, deleteAt: null },
          orderBy: { eventsCount: 'desc' },
          select: {
            id: true,
            name: true,
            organizationId: true,
            eventsCount: true,
            domain: true,
            types: true,
          },
        });
        return { clientType: 'root', projects };
      }

      const project = context.projectId
        ? await db.project.findUnique({
            where: { id: context.projectId },
            select: {
              id: true,
              name: true,
              organizationId: true,
              eventsCount: true,
              domain: true,
              types: true,
            },
          })
        : null;

      return {
        clientType: 'read',
        projects: project ? [project] : [],
      };
    })
  );
}
