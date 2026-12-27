import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { getRetentionCohortCore } from '../../../../chart/retention.service';
import {
  type McpToolDeps,
  projectIdSchema,
  resolveProjectId,
  withErrorHandling,
} from '../shared';

export function registerRetentionTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'get_retention_cohort',
    'Returns a weekly retention table for the last 12 weeks. Users are grouped by the week of their first activity in that period; each row has the cohort size (`sum`), the users still active in or after each week, starting with their own (`values`, cumulative, with 0 for weeks still to come), and their share from 0 to 1 (`percentages`). The first row, "Weighted Average", averages for each week the cohorts that have reached it. Use it to see how long users keep coming back; for one retention figure per week over a longer time use get_weekly_retention_series. The period is fixed, so the earliest cohorts also hold older users. Only identified users count, so a project that never identifies users gets an empty list.',
    {
      projectId: projectIdSchema(context),
    },
    async ({ projectId: inputProjectId }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        return getRetentionCohortCore(deps, projectId);
      })
  );
}
