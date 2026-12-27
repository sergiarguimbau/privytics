import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { queryEventsCore } from '../../../../event/event.service';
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
import { EVENT_COLUMNS_DEFAULT, EVENT_COLUMNS_EXTRA } from './columns';

const DEFAULT_EVENT_LIMIT = 20;
const MAX_EVENT_LIMIT = 100;

export function registerEventTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'query_events',
    `Returns individual raw events that Privytics stored for a project, newest first, one row per event with its time, name, path, country, device, referrer, revenue in cents and properties. Use it to check what was recorded or to look at examples. For totals and trends use get_analytics_overview or the breakdown tools, since this returns at most ${MAX_EVENT_LIMIT} events; for whole visits use query_sessions. Defaults to the last 30 days and ${DEFAULT_EVENT_LIMIT} events. Filters match exactly and are combined with AND. Person and session ids come only when asked for in \`fields\`.`,
    {
      projectId: projectIdSchema(context),
      ...zDateRange,
      eventNames: z
        .array(z.string())
        .optional()
        .describe(
          'Filter by event names (e.g. ["screen_view", "session_start"])'
        ),
      path: z.string().optional().describe('Filter by exact page path'),
      country: z
        .string()
        .optional()
        .describe('Filter by ISO 3166-1 alpha-2 country code (e.g. US, GB)'),
      city: z.string().optional().describe('Filter by city name'),
      device: z
        .string()
        .optional()
        .describe('Filter by device type (e.g. desktop, mobile, tablet)'),
      browser: z
        .string()
        .optional()
        .describe('Filter by browser name (e.g. Chrome, Firefox)'),
      os: z
        .string()
        .optional()
        .describe('Filter by OS name (e.g. Windows, macOS)'),
      referrer: z.string().optional().describe('Filter by referrer URL'),
      referrerName: z
        .string()
        .optional()
        .describe('Filter by referrer name (e.g. Google, Twitter)'),
      referrerType: z
        .string()
        .optional()
        .describe('Filter by referrer type (e.g. search, social, email)'),
      profileId: z
        .string()
        .optional()
        .describe('Filter events for a specific user profile ID'),
      properties: z
        .record(z.string(), z.string())
        .optional()
        .describe('Filter by custom event properties, as key and exact value. Keys go without the "properties." prefix (e.g. plan, __query.utm_source).'),
      fields: z
        .array(z.enum(EVENT_COLUMNS_EXTRA))
        .optional()
        .describe(
          `Extra columns to return; the defaults are ${EVENT_COLUMNS_DEFAULT.join(', ')}.`
        ),
      limit: zLimit(DEFAULT_EVENT_LIMIT, MAX_EVENT_LIMIT),
    },
    async ({ projectId: inputProjectId, fields, ...input }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const take = input.limit ?? DEFAULT_EVENT_LIMIT;
        const events = await queryEventsCore(deps, {
          ...input,
          ...resolveDateRange(input.startDate, input.endDate),
          projectId,
          limit: take + 1,
        });
        return table(events.slice(0, take), {
          limit: take,
          columns: [...EVENT_COLUMNS_DEFAULT, ...(fields ?? [])],
          sortedBy: 'created_at desc',
          unit: 'events',
          moreAvailable: events.length > take,
        });
      })
  );
}
