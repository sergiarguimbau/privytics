import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  getProfileMetrics,
  summarizeProfileMetrics,
} from '../../../../profile/profile.service';
import {
  type McpToolDeps,
  projectIdSchema,
  resolveProjectId,
  withErrorHandling,
} from '../shared';

export function registerProfileMetricTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'get_profile_metrics',
    'Returns lifetime totals for one person: sessions, page views, events, active days, average and p90 session duration in minutes, bounce rate, average seconds between sessions, revenue in cents, and first and last seen dates. Durations leave out visits of zero length, and conversionEvents counts every custom event, not only goals. Use it to judge how engaged or valuable one user is. For who they are and their latest events use get_profile, for each visit use get_profile_sessions, and for the whole project use get_analytics_overview. An unknown profile id returns an error; a known one without events returns zeros.',
    {
      projectId: projectIdSchema(context),
      profileId: z.string().describe('The profile ID to get metrics for'),
    },
    async ({ projectId: inputProjectId, profileId }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const raw = await getProfileMetrics(deps, profileId, projectId);
        if (!raw) {
          return { error: 'Profile not found or has no events', profileId };
        }
        return summarizeProfileMetrics(profileId, raw);
      })
  );
}
