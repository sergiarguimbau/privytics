import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  getGroupById,
  getGroupList,
  getGroupMemberProfiles,
  getGroupTypes,
} from '../../../../group/group.service';
import {
  type McpToolDeps,
  projectIdSchema,
  resolveProjectId,
  table,
  withErrorHandling,
  zLimit,
} from '../shared';

const DEFAULT_GROUP_LIMIT = 20;
const MAX_GROUP_LIMIT = 100;
const DEFAULT_MEMBER_LIMIT = 10;
const MAX_MEMBER_LIMIT = 50;

const GROUP_COLUMNS = [
  'id',
  'type',
  'name',
  'createdAt',
  'properties',
] as const;
const MEMBER_COLUMNS = ['id', 'firstName', 'lastName', 'lastSeenAt'] as const;

export function registerGroupTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'list_group_types',
    'Lists the kinds of group a project uses, such as company or team. Groups are the accounts that users belong to in B2B products. Use it to get the exact values for the type filter of find_groups, which returns the groups themselves. It returns type names only, without counts; an empty list means the project has no groups.',
    {
      projectId: projectIdSchema(context),
    },
    async ({ projectId: inputProjectId }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const types = await getGroupTypes(deps, projectId);
        return { types };
      })
  );

  server.tool(
    'find_groups',
    `Finds groups (the companies, teams or other accounts that users belong to) by type or by part of their name or id, newest first. Returns the id, type, name, creation date and properties of each, ${DEFAULT_GROUP_LIMIT} by default; without filters it lists the newest groups. Use it to get the groupId for get_group, which adds the members. For the valid types use list_group_types, and to find people use find_profiles. The search ignores case, and the type has to match exactly.`,
    {
      projectId: projectIdSchema(context),
      type: z
        .string()
        .optional()
        .describe(
          'Filter by group type (e.g. "company", "team"), as listed by list_group_types.'
        ),
      search: z
        .string()
        .optional()
        .describe('Partial match against group name or ID'),
      limit: zLimit(DEFAULT_GROUP_LIMIT, MAX_GROUP_LIMIT),
    },
    async ({ projectId: inputProjectId, type, search, limit }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const take = limit ?? DEFAULT_GROUP_LIMIT;
        const groups = await getGroupList(deps, {
          projectId,
          type,
          search,
          take: take + 1,
        });
        return table(groups.slice(0, take), {
          limit: take,
          columns: GROUP_COLUMNS,
          unit: 'groups',
          moreAvailable: groups.length > take,
        });
      })
  );

  server.tool(
    'get_group',
    `Returns one group (a company, team or other account) with its properties, its total number of members and a list of them with id, name and last seen date (${DEFAULT_MEMBER_LIMIT} by default, ${MAX_MEMBER_LIMIT} at most). Use it to see who belongs to an account. Emails are left out; get_profile has the details of one member. It takes an exact group id, and an unknown one returns an error; find_groups searches by name or type.`,
    {
      projectId: projectIdSchema(context),
      groupId: z.string().describe('The group ID to look up'),
      memberLimit: zLimit(DEFAULT_MEMBER_LIMIT, MAX_MEMBER_LIMIT),
    },
    async ({ projectId: inputProjectId, groupId, memberLimit }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const take = memberLimit ?? DEFAULT_MEMBER_LIMIT;
        const [group, members] = await Promise.all([
          getGroupById(deps, groupId, projectId),
          getGroupMemberProfiles(deps, {
            projectId,
            groupId,
            take,
          }),
        ]);

        if (!group) {
          return { error: 'Group not found', groupId };
        }

        return {
          group,
          member_count: members.count,
          members: table(members.data, {
            limit: take,
            columns: MEMBER_COLUMNS,
            unit: 'members',
            // `count` is the true total; the fetched page is capped at `take`.
            moreAvailable: members.count > members.data.length,
          }),
        };
      })
  );
}
