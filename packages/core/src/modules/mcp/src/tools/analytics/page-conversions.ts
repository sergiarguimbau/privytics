import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { getPageConversionsCore } from '../../../../overview/pages.service';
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

const DEFAULT_CONVERSION_LIMIT = 25;
const MAX_CONVERSION_LIMIT = 500;

export function registerPageConversionTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'get_page_conversions',
    `Ranks pages by how many unique users performed a conversion event, such as sign_up, within \`windowHours\` after viewing them. Each row has those users, the sessions that viewed the page (total_visitors) and conversion_rate, the users as a percentage of those sessions. Use it to see which pages come before a goal. A conversion counts for every page seen in that window before it, so the rows overlap and do not prove cause. Pages seen anonymously do not count when the conversion was sent with a user id. For a fixed sequence of steps use get_funnel, and for traffic alone use get_top_pages. Defaults to the last 30 days and the top ${DEFAULT_CONVERSION_LIMIT} pages.`,
    {
      projectId: projectIdSchema(context),
      ...zDateRange,
      conversionEvent: z
        .string()
        .describe(
          'The event name that counts as a conversion (e.g. "sign_up", "purchase", "trial_started"), as listed by list_event_names.'
        ),
      windowHours: z
        .number()
        .min(1)
        .max(720)
        .default(24)
        .optional()
        .describe(
          'How many hours after a page view a conversion still counts (default: 24). Use 1 for roughly the same visit, 168 for 7 days.'
        ),
      limit: zLimit(DEFAULT_CONVERSION_LIMIT, MAX_CONVERSION_LIMIT),
    },
    async ({
      projectId: inputProjectId,
      startDate: sd,
      endDate: ed,
      conversionEvent,
      windowHours,
      limit,
    }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const { startDate, endDate } = resolveDateRange(sd, ed);
        const take = limit ?? DEFAULT_CONVERSION_LIMIT;
        const pages = await getPageConversionsCore(deps, {
          projectId,
          startDate,
          endDate,
          conversionEvent,
          windowHours: windowHours ?? 24,
          limit: take + 1,
        });
        return {
          conversion_event: conversionEvent,
          window_hours: windowHours ?? 24,
          // SQL-limited, so there's no countable tail to roll up — the extra
          // fetched row just flags that more pages exist.
          ...table(pages.slice(0, take), {
            limit: take,
            columns: [
              'path',
              'origin',
              'unique_converters',
              'total_visitors',
              'conversion_rate',
            ],
            sortedBy: 'unique_converters',
            unit: 'pages',
            moreAvailable: pages.length > take,
          }),
        };
      })
  );
}
