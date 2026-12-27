import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  getEntryExitPagesCore,
  getTopPagesCore,
} from '../../../../overview/pages.service';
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

const DEFAULT_PAGE_LIMIT = 25;
const MAX_PAGE_LIMIT = 500;
const ENTRY_EXIT_PAGEVIEWS =
  'The pageviews of a row, and its revenue in cents, cover the entire sessions that started or ended on that page, including views of other pages but not revenue sent from a server. For the views of the page itself use get_top_pages or get_page_performance.';

type PageRow = {
  origin: string;
  path: string;
  sessions: number;
  pageviews: number;
  revenue?: number;
};

/**
 * Both page queries push their limit into ClickHouse, so we can't count the
 * tail to roll it up. Fetch one extra row instead: its presence is enough to
 * tell the model the list is capped, which stops it reporting "you have 25
 * pages" for a site with three thousand.
 */
function pageTable(rows: PageRow[], limit: number) {
  const hasRevenue = rows.some((row) => row.revenue !== undefined);
  return table(rows.slice(0, limit), {
    limit,
    columns: [
      'path',
      'origin',
      'sessions',
      'pageviews',
      ...(hasRevenue ? (['revenue'] as const) : []),
    ],
    sortedBy: 'sessions',
    unit: 'pages',
    moreAvailable: rows.length > limit,
  });
}

/** Explain entry/exit pageviews without changing the shared table schema. */
export function registerPageTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'get_top_pages',
    `Ranks the pages of a site by the sessions that viewed them, with the page views of each. Use it to see which pages get the most traffic. For bounce rate, time on page or a search by path use get_page_performance; for where visits start or end use get_entry_exit_pages; for pages that lead to a goal use get_page_conversions. Defaults to the last 30 days and the top ${DEFAULT_PAGE_LIMIT} pages, with a note when there are more. The same path on two domains gives two rows, told apart by origin. The revenue column stays at 0, because revenue is not tied to a page.`,
    {
      projectId: projectIdSchema(context),
      ...zDateRange,
      limit: zLimit(DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT),
    },
    async ({ projectId: inputProjectId, startDate: sd, endDate: ed, limit }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const { startDate, endDate } = resolveDateRange(sd, ed);
        const take = limit ?? DEFAULT_PAGE_LIMIT;
        const rows = await getTopPagesCore(deps, {
          projectId,
          startDate,
          endDate,
          limit: take + 1,
        });
        return pageTable(rows as PageRow[], take);
      })
  );

  server.tool(
    'get_entry_exit_pages',
    `Ranks the pages where visits start (mode "entry") or end (mode "exit") by number of sessions. Use it to find the main landing pages and the places where people leave. ${ENTRY_EXIT_PAGEVIEWS} Defaults to the last 30 days and the top ${DEFAULT_PAGE_LIMIT} pages, with a note when there are more.`,
    {
      projectId: projectIdSchema(context),
      ...zDateRange,
      mode: z
        .enum(['entry', 'exit'])
        .describe(
          '"entry" for pages visitors land on first, "exit" for pages they leave from'
        ),
      limit: zLimit(DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT),
    },
    async ({
      projectId: inputProjectId,
      startDate: sd,
      endDate: ed,
      mode,
      limit,
    }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const { startDate, endDate } = resolveDateRange(sd, ed);
        const take = limit ?? DEFAULT_PAGE_LIMIT;
        const rows = await getEntryExitPagesCore(deps, {
          projectId,
          startDate,
          endDate,
          mode,
          limit: take + 1,
        });
        return {
          mode,
          metric_definitions: { pageviews: ENTRY_EXIT_PAGEVIEWS },
          ...pageTable(rows as PageRow[], take),
        };
      })
  );
}
