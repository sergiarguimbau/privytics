import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { getRetentionLastSeenSeries } from '../../../../chart/retention.service';
import {
  type McpToolDeps,
  projectIdSchema,
  resolveProjectId,
  table,
  withErrorHandling,
} from '../shared';

/** Guard for the opt-in raw histogram: one row per distinct "days ago" value. */
const MAX_DISTRIBUTION_ROWS = 200;

export function registerEngagementTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'get_user_last_seen_distribution',
    'Counts users by how long ago they were last active: 0-7, 8-14, 15-30, 31-60 and over 60 days. Use it to size the active, lapsing and lost user base as of today. It covers the whole history of the project and only identified users, not anonymous visitors. With includeDistribution it adds the count for each day. To list the people who stopped coming use find_profiles with inactiveDays, which also returns anonymous visitors, and for active users over time use get_rolling_active_users.',
    {
      projectId: projectIdSchema(context),
      includeDistribution: z
        .boolean()
        .default(false)
        .optional()
        .describe(
          'Also return the number of users for each distinct count of days since last seen. Off by default.'
        ),
    },
    async ({ projectId: inputProjectId, includeDistribution }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const raw = await getRetentionLastSeenSeries(deps, { projectId });

        let active_0_7 = 0;
        let active_8_14 = 0;
        let active_15_30 = 0;
        let active_31_60 = 0;
        let churned_60_plus = 0;

        for (const row of raw) {
          if (row.days <= 7) {
            active_0_7 += row.users;
          } else if (row.days <= 14) {
            active_8_14 += row.users;
          } else if (row.days <= 30) {
            active_15_30 += row.users;
          } else if (row.days <= 60) {
            active_31_60 += row.users;
          } else {
            churned_60_plus += row.users;
          }
        }

        const total =
          active_0_7 +
          active_8_14 +
          active_15_30 +
          active_31_60 +
          churned_60_plus;

        return {
          summary: {
            total_identified_users: total,
            active_last_7_days: active_0_7,
            active_8_to_14_days: active_8_14,
            active_15_to_30_days: active_15_30,
            inactive_31_to_60_days: active_31_60,
            churned_60_plus_days: churned_60_plus,
          },
          ...(includeDistribution
            ? {
                distribution: table(raw, {
                  limit: MAX_DISTRIBUTION_ROWS,
                  columns: ['days', 'users'],
                  sum: ['users'],
                  sortedBy: 'days',
                  unit: 'buckets',
                }),
              }
            : {}),
        };
      })
  );
}
