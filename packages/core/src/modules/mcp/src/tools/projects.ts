import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceDeps } from '../../../../services';
import {
  canWriteProject,
  resolveProjectAccess,
} from '../../../../shared/access-lookups';
import {
  isOrganizationAdminRole,
  normalizeOrganizationRole,
} from '../../../organization/organization.constants';
import { countOwnedOrganizations } from '../../../organization/organization.service';
import { isFreeProjectLimitReached } from '../../../project/project.service';
import type { McpAuthContext } from '../auth';
import { billingUrl, projectDashboardUrl } from './setup';
import { type McpToolDeps, withErrorHandling } from './shared';

const DESCRIPTIONS: Record<McpAuthContext['clientType'], string> = {
  root: 'Lists the projects in your organization with their id, name, domain, types and event count.',
  read: 'Returns the single project this client has access to.',
  user: 'Lists your workspaces and the projects you can access in each, with plan state and whether events have arrived.',
};

/** Privytics: every project the user can open, across their workspaces. */
async function listUserProjects(deps: ServiceDeps, userId: string) {
  const { db, config } = deps;
  const members = await db.member.findMany({
    where: { userId },
    select: {
      role: true,
      projectScope: true,
      organization: {
        select: {
          id: true,
          name: true,
          subscriptionState: true,
        },
      },
      projects: { select: { projectId: true, level: true } },
    },
  });
  const [projects, ownedOrganizations] = await Promise.all([
    db.project.findMany({
      where: {
        organizationId: { in: members.map((m) => m.organization.id) },
        deleteAt: null,
      },
      orderBy: { eventsCount: 'desc' },
      select: {
        id: true,
        name: true,
        organizationId: true,
        domain: true,
        types: true,
        cors: true,
        firstEventAt: true,
      },
    }),
    countOwnedOrganizations(deps, userId),
  ]);
  const organizations = await Promise.all(
    members.map(async ({ organization, role }) => {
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
        billingUrl: billingUrl(config, organization.id),
      };
    })
  );
  const memberOf = new Map(members.map((m) => [m.organization.id, m]));
  return {
    organizations,
    projects: projects.flatMap(({ cors, firstEventAt, ...project }) => {
      const member = memberOf.get(project.organizationId);
      const access =
        member &&
        resolveProjectAccess({
          role: member.role,
          projectScope: member.projectScope,
          grant:
            member.projects.find((row) => row.projectId === project.id) ?? null,
        });
      if (!access) {
        return [];
      }
      return [
        {
          ...project,
          allowedOrigins: cors,
          firstEventAt: firstEventAt?.toISOString() ?? null,
          access: canWriteProject(access) ? 'write' : 'read',
          dashboardUrl: projectDashboardUrl(
            config,
            project.organizationId,
            project.id
          ),
        },
      ];
    }),
    newWorkspaceIncludesFreePlan: ownedOrganizations === 0,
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
