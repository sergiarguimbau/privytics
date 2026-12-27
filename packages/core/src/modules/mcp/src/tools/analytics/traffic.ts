import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { TrafficColumn } from '../../../../overview/overview.service';
import { getTrafficBreakdownCore } from '../../../../overview/overview.service';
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

const DEFAULT_BREAKDOWN_LIMIT = 25;
const MAX_BREAKDOWN_LIMIT = 500;

/** Rows come back as `{ prefix?, name, sessions, pageviews, revenue? }`. */
type BreakdownRow = {
  prefix?: string;
  name: string | null;
  sessions: number;
  pageviews: number;
  revenue?: number;
};

/**
 * Every breakdown here is a ranked long-tail distribution: on openpanel.dev
 * `referrer_name` returns 740 rows where the top 10 are 91% of sessions and 596
 * rows have two sessions or fewer. Returning the whole tail costs ~23k tokens to
 * say nothing, so we keep the head and roll the rest into one `(other)` row —
 * which keeps the totals correct, unlike a plain truncation.
 */
function breakdownTable(rows: BreakdownRow[], limit: number, unit: string) {
  const hasPrefix = rows.some((row) => row.prefix !== undefined);
  const hasRevenue = rows.some((row) => row.revenue !== undefined);
  const columns: (keyof BreakdownRow & string)[] = [
    'name',
    ...(hasPrefix ? (['prefix'] as const) : []),
    'sessions',
    'pageviews',
    ...(hasRevenue ? (['revenue'] as const) : []),
  ];

  return table(rows, {
    limit,
    columns,
    sum: [
      'sessions',
      'pageviews',
      ...(hasRevenue ? (['revenue'] as const) : []),
    ],
    sortedBy: 'sessions',
    unit,
  });
}

export function registerTrafficTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'get_top_referrers',
    `Ranks the traffic sources of a site by sessions, with page views and revenue in cents (revenue sent from a server is not included), grouped by referrer name, type or full URL, or by UTM source, medium or campaign. Use it to see which sites and campaigns send visitors. For the location of the visitors use get_country_breakdown, and to look at individual visits from one source use query_sessions. A null name means direct traffic when grouping by referrer name, direct or unrecognised sites when grouping by type, and no tag when grouping by UTM. Defaults to the last 30 days and the top ${DEFAULT_BREAKDOWN_LIMIT}; the rest, up to 1,000 values in all, are added up in a final "(other)" row.`,
    {
      projectId: projectIdSchema(context),
      ...zDateRange,
      breakdown: z
        .enum([
          'referrer_name',
          'referrer_type',
          'referrer',
          'utm_source',
          'utm_medium',
          'utm_campaign',
        ])
        .default('referrer_name')
        .optional()
        .describe(
          'How to group referrers: by name (Google, Twitter), type (search, social), full URL, or UTM params'
        ),
      limit: zLimit(DEFAULT_BREAKDOWN_LIMIT, MAX_BREAKDOWN_LIMIT),
    },
    async ({
      projectId: inputProjectId,
      startDate: sd,
      endDate: ed,
      breakdown,
      limit,
    }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const { startDate, endDate } = resolveDateRange(sd, ed);
        const rows = await getTrafficBreakdownCore(deps, {
          projectId,
          startDate,
          endDate,
          column: (breakdown ?? 'referrer_name') as TrafficColumn,
        });
        return breakdownTable(
          rows as BreakdownRow[],
          limit ?? DEFAULT_BREAKDOWN_LIMIT,
          'sources'
        );
      })
  );

  server.tool(
    'get_country_breakdown',
    `Ranks the countries, regions or cities of a site's visitors by sessions, with page views and revenue in cents (revenue sent from a server is not included). Use it to see where in the world the audience is. For the sites and campaigns that send visitors use get_top_referrers, and for their devices use get_device_breakdown. The counts are sessions, not unique people. Defaults to countries, the last 30 days and the top ${DEFAULT_BREAKDOWN_LIMIT}; the rest, up to 1,000 values in all, are added up in a final "(other)" row.`,
    {
      projectId: projectIdSchema(context),
      ...zDateRange,
      breakdown: z
        .enum(['country', 'region', 'city'])
        .default('country')
        .optional()
        .describe('Geographic grouping level (default: country)'),
      limit: zLimit(DEFAULT_BREAKDOWN_LIMIT, MAX_BREAKDOWN_LIMIT),
    },
    async ({
      projectId: inputProjectId,
      startDate: sd,
      endDate: ed,
      breakdown,
      limit,
    }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const { startDate, endDate } = resolveDateRange(sd, ed);
        const rows = await getTrafficBreakdownCore(deps, {
          projectId,
          startDate,
          endDate,
          column: (breakdown ?? 'country') as TrafficColumn,
        });
        return breakdownTable(
          rows as BreakdownRow[],
          limit ?? DEFAULT_BREAKDOWN_LIMIT,
          'locations'
        );
      })
  );

  server.tool(
    'get_device_breakdown',
    `Ranks the device types, browsers or operating systems of a site's visitors by sessions, with page views and revenue in cents (revenue sent from a server is not included). Use it to see what people browse with. Each call covers one dimension. For their location use get_country_breakdown, and for traffic sources use get_top_referrers. The counts are sessions, not unique people. Defaults to device types, the last 30 days and the top ${DEFAULT_BREAKDOWN_LIMIT}; the rest, up to 1,000 values in all, are added up in a final "(other)" row.`,
    {
      projectId: projectIdSchema(context),
      ...zDateRange,
      breakdown: z
        .enum(['device', 'browser', 'os'])
        .default('device')
        .optional()
        .describe(
          'Device dimension: "device" (desktop/mobile/tablet), "browser" (Chrome/Firefox), or "os" (Windows/macOS)'
        ),
      limit: zLimit(DEFAULT_BREAKDOWN_LIMIT, MAX_BREAKDOWN_LIMIT),
    },
    async ({
      projectId: inputProjectId,
      startDate: sd,
      endDate: ed,
      breakdown,
      limit,
    }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const { startDate, endDate } = resolveDateRange(sd, ed);
        const rows = await getTrafficBreakdownCore(deps, {
          projectId,
          startDate,
          endDate,
          column: (breakdown ?? 'device') as TrafficColumn,
        });
        return breakdownTable(
          rows as BreakdownRow[],
          limit ?? DEFAULT_BREAKDOWN_LIMIT,
          'devices'
        );
      })
  );
}
