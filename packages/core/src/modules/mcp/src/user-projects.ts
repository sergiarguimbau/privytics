import type { Db } from '../../../context';
import { resolveProjectAccess } from '../../../shared/access-lookups';

/** Privytics: a user's memberships and every project they can open, most events first. */
export async function listUserAccess(db: Db, userId: string) {
  const memberships = await db.member.findMany({
    where: { userId },
    select: {
      role: true,
      projectScope: true,
      organization: {
        select: { id: true, name: true, subscriptionState: true },
      },
      projects: { select: { projectId: true, level: true } },
    },
  });
  const rows = await db.project.findMany({
    where: {
      organizationId: { in: memberships.map((m) => m.organization.id) },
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
      eventsCount: true,
    },
  });
  const memberOf = new Map(memberships.map((m) => [m.organization.id, m]));
  const projects = rows.flatMap((project) => {
    const member = memberOf.get(project.organizationId);
    const access =
      member &&
      resolveProjectAccess({
        role: member.role,
        projectScope: member.projectScope,
        grant:
          member.projects.find((row) => row.projectId === project.id) ?? null,
      });
    return access ? [{ ...project, access }] : [];
  });
  return { memberships, projects };
}
