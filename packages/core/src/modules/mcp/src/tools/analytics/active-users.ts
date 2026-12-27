import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  getRetentionSeries,
  getRollingActiveUsers,
} from '../../../../chart/retention.service';
import {
  type McpToolDeps,
  projectIdSchema,
  resolveProjectId,
  table,
  withErrorHandling,
  zLimit,
} from '../shared';

/**
 * Both underlying queries return a project's entire history with no date bound,
 * so the response grows forever as the project ages. Trends are read from the
 * recent end, so we keep the most recent points and say how many we dropped.
 */
const DEFAULT_DAILY_POINTS = 90;
const MAX_DAILY_POINTS = 730;
const DEFAULT_WEEKLY_POINTS = 26;
const MAX_WEEKLY_POINTS = 260;

/** Keep the tail (most recent) rather than the head, then restore date order. */
function mostRecent<T>(rows: T[], take: number): T[] {
  return rows.length <= take ? rows : rows.slice(rows.length - take);
}

export function registerActiveUserTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'get_rolling_active_users',
    `Returns one row per day with the unique users active in the window that ends that day: days=1 gives DAU, days=7 WAU and days=30 MAU. Use it to see whether the active audience grows or shrinks. Anonymous visitors count once for each day they visit, so WAU and MAU can count one several times. A day whose window has no activity has no row. It takes no date range: \`limit\` is the number of most recent days, ${DEFAULT_DAILY_POINTS} by default. For visitors between two dates use get_analytics_overview, and to see whether users come back use get_weekly_retention_series or get_retention_cohort.`,
    {
      projectId: projectIdSchema(context),
      days: z
        .number()
        .int()
        .min(1)
        .max(90)
        .describe('Rolling window in days. 1 = DAU, 7 = WAU, 30 = MAU.'),
      limit: zLimit(DEFAULT_DAILY_POINTS, MAX_DAILY_POINTS),
    },
    async ({ projectId: inputProjectId, days, limit }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const take = limit ?? DEFAULT_DAILY_POINTS;
        const data = await getRollingActiveUsers(deps, { projectId, days });
        const recent = mostRecent(data, take);
        return {
          window_days: days,
          label:
            days === 1
              ? 'DAU'
              : days === 7
                ? 'WAU'
                : days === 30
                  ? 'MAU'
                  : `${days}d active`,
          ...(data.length > recent.length
            ? {
                series_note: `Showing the most recent ${recent.length} of ${data.length} days. Raise \`limit\` for more history.`,
              }
            : {}),
          series: table(recent, {
            limit: take,
            columns: ['date', 'users'],
            sortedBy: 'date',
            unit: 'days',
          }),
        };
      })
  );

  server.tool(
    'get_weekly_retention_series',
    `Returns one row per week with the users active that week, how many of them came back the week after, and that share as a percentage. Use it to see whether week-to-week retention is improving. To follow the same group of users over several weeks use get_retention_cohort. Only identified users count, and weeks without any have no row. It takes no date range: \`limit\` is the number of most recent weeks, ${DEFAULT_WEEKLY_POINTS} by default. The current week and the one before it read low, because the week after each is not complete yet.`,
    {
      projectId: projectIdSchema(context),
      limit: zLimit(DEFAULT_WEEKLY_POINTS, MAX_WEEKLY_POINTS),
    },
    async ({ projectId: inputProjectId, limit }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const take = limit ?? DEFAULT_WEEKLY_POINTS;
        const data = await getRetentionSeries(deps, { projectId });
        const recent = mostRecent(data, take);
        return {
          ...(data.length > recent.length
            ? {
                series_note: `Showing the most recent ${recent.length} of ${data.length} weeks. Raise \`limit\` for more history.`,
              }
            : {}),
          ...table(recent, {
            limit: take,
            columns: ['date', 'active_users', 'retained_users', 'retention'],
            sortedBy: 'date',
            unit: 'weeks',
          }),
        };
      })
  );
}
