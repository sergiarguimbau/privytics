import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  computeOpportunities,
  getGscQueries,
  getGscQueryDetails,
} from '../../../../gsc/gsc.service';
import {
  MAX_SERIES_POINTS,
  type McpToolDeps,
  projectIdSchema,
  resolveDateRange,
  table,
  withErrorHandling,
  zDateRange,
  zLimit,
} from '../shared';
import { resolveGscProjectId } from './connection';

const DEFAULT_GSC_LIMIT = 25;
const MAX_GSC_LIMIT = 1000;
const DEFAULT_DETAIL_PAGES = 25;
const DEFAULT_OPPORTUNITY_LIMIT = 25;
const MAX_OPPORTUNITY_LIMIT = 200;

/** `ctr` and `position` are averages — only the counts can be summed. */
const GSC_ADDITIVE = ['clicks', 'impressions'] as const;

export function registerGscQueryTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'gsc_get_top_queries',
    `Get the top search queries driving traffic from Google Search, ranked by clicks. Includes impressions, CTR, and average position for each query. Returns the top ${DEFAULT_GSC_LIMIT}; the tail is aggregated into a trailing "(other)" row for clicks and impressions. Requires Google Search Console to be connected for the project.`,
    {
      projectId: projectIdSchema(context),
      ...zDateRange,
      limit: zLimit(DEFAULT_GSC_LIMIT, MAX_GSC_LIMIT),
    },
    async ({ projectId: inputProjectId, startDate: sd, endDate: ed, limit }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveGscProjectId(
          deps,
          context,
          inputProjectId
        );
        const { startDate, endDate } = resolveDateRange(sd, ed);
        // Fetch the full ranked set (capped) so the tail can be rolled up
        // rather than silently cut.
        const queries = await getGscQueries(
          deps,
          projectId,
          startDate,
          endDate,
          MAX_GSC_LIMIT
        );
        return table(queries, {
          limit: limit ?? DEFAULT_GSC_LIMIT,
          columns: ['query', 'clicks', 'impressions', 'ctr', 'position'],
          sum: [...GSC_ADDITIVE],
          sortedBy: 'clicks',
          unit: 'queries',
        });
      })
  );

  server.tool(
    'gsc_get_query_opportunities',
    `Find search queries ranking in positions 4-20 with enough impressions that a higher rank or a better click-through rate would bring more clicks. Ranked by opportunity score, each with a short reason. Returns the top ${DEFAULT_OPPORTUNITY_LIMIT} by default, up to ${MAX_OPPORTUNITY_LIMIT} with limit. Requires Google Search Console to be connected for the project.`,
    {
      projectId: projectIdSchema(context),
      ...zDateRange,
      minImpressions: z
        .number()
        .min(1)
        .default(50)
        .optional()
        .describe(
          'Minimum impressions per query (default: 50). Queries under 50 impressions are never opportunities, so a lower value changes nothing.'
        ),
      limit: zLimit(DEFAULT_OPPORTUNITY_LIMIT, MAX_OPPORTUNITY_LIMIT),
    },
    async ({
      projectId: inputProjectId,
      startDate: sd,
      endDate: ed,
      minImpressions,
      limit,
    }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveGscProjectId(
          deps,
          context,
          inputProjectId
        );
        const { startDate, endDate } = resolveDateRange(sd, ed);
        const take = limit ?? DEFAULT_OPPORTUNITY_LIMIT;
        const queries = await getGscQueries(
          deps,
          projectId,
          startDate,
          endDate,
          5000
        );
        const filtered = queries.filter(
          (q) => q.impressions >= (minImpressions ?? 50)
        );
        // Compute one past the limit so the table can flag that more exist.
        const opportunities = computeOpportunities(filtered, take + 1);
        return {
          total_analyzed: filtered.length,
          min_impressions: minImpressions ?? 50,
          ...table(opportunities.slice(0, take), {
            limit: take,
            columns: [
              'query',
              'clicks',
              'impressions',
              'ctr',
              'position',
              'opportunity_score',
              'reason',
            ],
            sortedBy: 'opportunity_score',
            unit: 'opportunities',
            moreAvailable: opportunities.length > take,
          }),
        };
      })
  );

  server.tool(
    'gsc_get_query_details',
    'Get detailed Search Console data for a specific search query: a time-series of performance plus the pages that rank for that query. Requires Google Search Console to be connected for the project.',
    {
      projectId: projectIdSchema(context),
      ...zDateRange,
      query: z
        .string()
        .describe(
          'The search query to get details for (e.g. "best analytics tools")'
        ),
      limit: zLimit(DEFAULT_DETAIL_PAGES, MAX_GSC_LIMIT),
    },
    async ({
      projectId: inputProjectId,
      startDate: sd,
      endDate: ed,
      query,
      limit,
    }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveGscProjectId(
          deps,
          context,
          inputProjectId
        );
        const { startDate, endDate } = resolveDateRange(sd, ed);
        const details = await getGscQueryDetails(
          deps,
          projectId,
          query,
          startDate,
          endDate
        );
        return {
          query,
          timeseries: table(details.timeseries, {
            limit: MAX_SERIES_POINTS,
            columns: ['date', 'clicks', 'impressions', 'ctr', 'position'],
            sortedBy: 'date',
            unit: 'days',
          }),
          pages: table(details.pages, {
            limit: limit ?? DEFAULT_DETAIL_PAGES,
            columns: ['page', 'clicks', 'impressions', 'ctr', 'position'],
            sum: [...GSC_ADDITIVE],
            sortedBy: 'clicks',
            unit: 'pages',
          }),
        };
      })
  );
}
