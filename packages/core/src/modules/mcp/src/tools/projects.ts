import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceDeps } from '../../../../services';
import {
  canWriteProject,
  resolveProjectAccess,
} from '../../../../shared/access-lookups';
import type { McpAuthContext } from '../auth';
import { type McpToolDeps, withErrorHandling } from './shared';

const DESCRIPTIONS: Record<McpAuthContext['clientType'], string> = {
  root: 'Lists the projects in your organization with their id, name, domain, types and event count.',
  read: 'Returns the single project this client has access to.',
  user: 'Lists your workspaces and the projects you can access in each, with your access level.',
};

/** Privytics: every project the user can open, across their workspaces. */
async function listUserProjects({ db }: ServiceDeps, userId: string) {
  const members = await db.member.findMany({
    where: { userId },
    select: {
      role: true,
      projectScope: true,
      organization: { select: { id: true, name: true } },
      projects: { select: { projectId: true, level: true } },
    },
  });
  const projects = await db.project.findMany({
    where: {
      organizationId: { in: members.map((m) => m.organization.id) },
      deleteAt: null,
    },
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
  const memberOf = new Map(members.map((m) => [m.organization.id, m]));
  return {
    organizations: members.map(({ organization, role }) => ({
      ...organization,
      role,
    })),
    projects: projects.flatMap((project) => {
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
        { ...project, access: canWriteProject(access) ? 'write' : 'read' },
      ];
    }),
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
