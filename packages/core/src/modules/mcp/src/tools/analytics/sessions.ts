import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { querySessionsCore } from '../../../../session/session.service';
import { dashboardBaseUrl } from '../dashboard-links';
import {
  type McpToolDeps,
  projectIdSchema,
  resolveDateRange,
  resolveProjectId,
  table,
  withErrorHandling,
  zDateRange,
  zLimit,
} from '../shared';
import { SESSION_COLUMNS_DEFAULT, SESSION_COLUMNS_EXTRA } from './columns';

const DEFAULT_SESSION_LIMIT = 20;
const MAX_SESSION_LIMIT = 100;

export function registerSessionTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'query_sessions',
    `Returns individual visits (sessions) that Privytics stored for a project, newest first, with duration in milliseconds, revenue in cents, page views, entry and exit page, bounce flag, country, device and referrer. Use it to look at examples of visits from one source, place or device. For totals use get_analytics_overview or the breakdown tools, since this returns at most ${MAX_SESSION_LIMIT} sessions; for one person's visits without a date limit use get_profile_sessions; for single actions use query_events. Defaults to the last 30 days and ${DEFAULT_SESSION_LIMIT} sessions. Filters match exactly and are combined with AND. A session link is the returned \`session_url_template\` with the session \`id\` in place of {id}.`,
    {
      projectId: projectIdSchema(context),
      ...zDateRange,
      country: z
        .string()
        .optional()
        .describe('Filter by ISO 3166-1 alpha-2 country code'),
      city: z.string().optional().describe('Filter by city name'),
      device: z
        .string()
        .optional()
        .describe('Filter by device type (desktop, mobile, tablet)'),
      browser: z.string().optional().describe('Filter by browser name'),
      os: z.string().optional().describe('Filter by OS name'),
      referrer: z.string().optional().describe('Filter by referrer URL'),
      referrerName: z.string().optional().describe('Filter by referrer name'),
      referrerType: z
        .string()
        .optional()
        .describe('Filter by referrer type (e.g. search, social, email, ai). Direct visits and unrecognised sites have no type and cannot be filtered this way.'),
      profileId: z
        .string()
        .optional()
        .describe('Filter sessions for a specific user profile ID'),
      fields: z
        .array(z.enum(SESSION_COLUMNS_EXTRA))
        .optional()
        .describe(
          `Extra columns to return; the defaults are ${SESSION_COLUMNS_DEFAULT.join(', ')}.`
        ),
      limit: zLimit(DEFAULT_SESSION_LIMIT, MAX_SESSION_LIMIT),
    },
    async ({ projectId: inputProjectId, fields, ...input }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const take = input.limit ?? DEFAULT_SESSION_LIMIT;
        const sessions = await querySessionsCore(deps, {
          ...input,
          ...resolveDateRange(input.startDate, input.endDate),
          projectId,
          limit: take + 1,
        });
        return {
          // One template beats stamping a ~90-character absolute URL onto every
          // row — the model can substitute `id` itself.
          session_url_template: `${dashboardBaseUrl(deps.config)}/${context.organizationId}/${projectId}/sessions/{id}`,
          ...table(sessions.slice(0, take), {
            limit: take,
            columns: [...SESSION_COLUMNS_DEFAULT, ...(fields ?? [])],
            sortedBy: 'created_at desc',
            unit: 'sessions',
            moreAvailable: sessions.length > take,
          }),
        };
      })
  );
}
