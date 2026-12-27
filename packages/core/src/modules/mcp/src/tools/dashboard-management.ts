import type {
  McpServer,
  RegisteredTool,
} from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { CoreConfig } from '../../../../config';
import type { ServiceDeps } from '../../../../services';
import { getId } from '../../../../slug-id';
import { getProjectById } from '../../../project/project.service';
import {
  GRID_COLUMNS,
  GRID_MAX_ROWS,
  GRID_ROW_HEIGHT,
  zReport,
} from '../../../report/report.constants';
import type { McpAuthContext } from '../auth';
import { requireDashboard } from './dashboard-access';
import { dashboardBaseUrl } from './dashboard-links';
import {
  type McpToolDeps,
  projectIdSchema,
  resolveProjectId,
  withErrorHandling,
} from './shared';

const CUSTOM_DATE_DESCRIPTION =
  'in YYYY-MM-DD format. Required when range is "custom" and ignored otherwise.';

const reportSchema = zReport
  .omit({ projectId: true, limit: true, offset: true })
  .extend({
    startDate: zReport.shape.startDate.describe(
      `First day, ${CUSTOM_DATE_DESCRIPTION}`
    ),
    endDate: zReport.shape.endDate.describe(
      `Last day, ${CUSTOM_DATE_DESCRIPTION}`
    ),
  })
  .strict()
  .superRefine((report, ctx) => {
    if (report.range !== 'custom') {
      return;
    }

    const dates = [
      ['startDate', report.startDate],
      ['endDate', report.endDate],
    ] as const;

    for (const [field, value] of dates) {
      if (!isValidDateOnly(value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [field],
          message: `${field} is required in YYYY-MM-DD format for custom ranges`,
        });
      }
    }

    if (
      isValidDateOnly(report.startDate) &&
      isValidDateOnly(report.endDate) &&
      report.startDate! > report.endDate!
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'endDate must be on or after startDate',
      });
    }
  });

const GRID_DESCRIPTION = `Grid units: ${GRID_COLUMNS} columns across the dashboard, rows ${GRID_ROW_HEIGHT}px tall. A half-width chart is w ${GRID_COLUMNS / 2}, h 8.`;
const zColumn = z.number().int().nonnegative().max(GRID_COLUMNS);
const zColumnSpan = z.number().int().positive().max(GRID_COLUMNS);
const zRow = z.number().int().nonnegative().max(GRID_MAX_ROWS);
const zRowSpan = z.number().int().positive().max(GRID_MAX_ROWS);

const layoutSchema = z
  .object({
    x: zColumn,
    y: zRow,
    w: zColumnSpan,
    h: zRowSpan,
    minW: zColumnSpan.optional(),
    minH: zRowSpan.optional(),
    maxW: zColumnSpan.optional(),
    maxH: zRowSpan.optional(),
  })
  .superRefine((layout, ctx) => {
    if (
      layout.minW !== undefined &&
      layout.maxW !== undefined &&
      layout.maxW < layout.minW
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxW'],
        message: 'maxW must be greater than or equal to minW',
      });
    }
    if (layout.minW !== undefined && layout.minW > layout.w) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minW'],
        message: 'minW must be less than or equal to w',
      });
    }
    if (layout.maxW !== undefined && layout.maxW < layout.w) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxW'],
        message: 'maxW must be greater than or equal to w',
      });
    }
    if (
      layout.minH !== undefined &&
      layout.maxH !== undefined &&
      layout.maxH < layout.minH
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxH'],
        message: 'maxH must be greater than or equal to minH',
      });
    }
    if (layout.minH !== undefined && layout.minH > layout.h) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minH'],
        message: 'minH must be less than or equal to h',
      });
    }
    if (layout.maxH !== undefined && layout.maxH < layout.h) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxH'],
        message: 'maxH must be greater than or equal to h',
      });
    }
  });

function isValidDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function dashboardUrl(
  config: CoreConfig,
  organizationId: string,
  projectId: string,
  dashboardId: string
) {
  return `${dashboardBaseUrl(config)}/${organizationId}/${projectId}/dashboards/${dashboardId}`;
}

function reportUrl(
  config: CoreConfig,
  organizationId: string,
  projectId: string,
  reportId: string
) {
  return `${dashboardBaseUrl(config)}/${organizationId}/${projectId}/reports/${reportId}`;
}

// `dbNull` is `Prisma.DbNull` (explicit SQL NULL on a nullable Json column),
// passed as `unknown` via `McpToolDeps.dbJsonNull` instead of importing
// `@openpanel/db` here.
function reportData(report: z.infer<typeof reportSchema>, dbNull: unknown) {
  return {
    name: report.name,
    events: report.series,
    globalFilters: report.globalFilters ?? [],
    interval: report.interval,
    breakdowns: report.breakdowns,
    chartType: report.chartType,
    lineType: report.lineType,
    range: report.range,
    formula: report.formula ?? null,
    previous: report.previous ?? false,
    unit: report.unit ?? null,
    metric: report.metric,
    options: report.options ?? dbNull,
    visibleSeries: report.visibleSeries ?? [],
    startDate: report.range === 'custom' ? report.startDate : null,
    endDate: report.range === 'custom' ? report.endDate : null,
  };
}

async function requireReport(
  db: ServiceDeps['db'],
  projectId: string,
  reportId: string
) {
  const report = await db.report.findFirst({
    where: { id: reportId, projectId },
  });
  if (!report) {
    throw new Error('Report not found');
  }
  return report;
}

function withDashboardUrl(
  config: CoreConfig,
  organizationId: string,
  projectId: string,
  dashboard: {
    id: string;
    name: string;
    projectId: string;
    organizationId: string;
    createdAt: Date;
    updatedAt: Date;
  }
) {
  // Explicit fields: getDashboardById includes the full project row, which is
  // more than this tool should hand back.
  return {
    id: dashboard.id,
    name: dashboard.name,
    projectId: dashboard.projectId,
    organizationId: dashboard.organizationId,
    createdAt: dashboard.createdAt,
    updatedAt: dashboard.updatedAt,
    dashboard_url: dashboardUrl(
      config,
      organizationId,
      projectId,
      dashboard.id
    ),
  };
}

function withReportUrl(
  config: CoreConfig,
  organizationId: string,
  projectId: string,
  report: { id: string }
) {
  return {
    ...report,
    // Keep the existing MCP report-tool field name for this report URL.
    dashboard_url: reportUrl(config, organizationId, projectId, report.id),
  };
}

function canonicalReportConfig(report: {
  name: string;
  events: unknown;
  globalFilters: unknown;
  interval: string;
  breakdowns: unknown;
  chartType: string;
  lineType: string;
  range: string;
  formula: string | null;
  previous: boolean;
  unit: string | null;
  metric: string;
  options: unknown;
  visibleSeries: string[];
  startDate: string | null;
  endDate: string | null;
}) {
  return {
    name: report.name,
    series: report.events,
    globalFilters: report.globalFilters,
    interval: report.interval,
    breakdowns: report.breakdowns,
    chartType: report.chartType,
    lineType: report.lineType,
    range: report.range,
    startDate: report.startDate,
    endDate: report.endDate,
    previous: report.previous,
    formula: report.formula ?? undefined,
    metric: report.metric,
    unit: report.unit ?? undefined,
    options: report.options ?? undefined,
    visibleSeries: report.visibleSeries,
  };
}

const READ_ONLY_MESSAGE = 'You have read-only access to this project.';

/**
 * The tool list an MCP client receives differs by `clientType`: read clients
 * get the read tools only, root clients get both halves. The split is two
 * functions rather than an early return inside one, so a tool cannot change
 * audience by being added on the wrong side of a line.
 * Privytics: users get both halves too; their role decides per project.
 */
export function registerDashboardManagementTools(
  server: McpServer,
  tools: McpToolDeps
) {
  registerDashboardReadTools(server, tools);
  if (tools.context.clientType !== 'read') {
    registerDashboardWriteTools(guardWrites(server, tools.context), tools);
  }
}

/**
 * Privytics: where writing is authorized. Without write access every write
 * tool keeps its schema and answers the read-only error.
 */
function guardWrites(server: McpServer, context: McpAuthContext): McpServer {
  if (context.canWrite) {
    return server;
  }
  const register = server.tool.bind(server) as (
    ...args: unknown[]
  ) => RegisteredTool;
  const guarded: McpServer = Object.create(server);
  guarded.tool = ((...args: unknown[]) =>
    register(...args.slice(0, -1), () => ({
      content: [{ type: 'text' as const, text: READ_ONLY_MESSAGE }],
      isError: true,
    }))) as McpServer['tool'];
  return guarded;
}

function registerDashboardReadTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'get_dashboard',
    'Returns one dashboard with the saved configuration, grid layout and link of every report in it. Use it to see how the charts are set up, or to get the current config that update_report replaces. It returns settings, not results: get_report_data runs a report, and list_reports gives a shorter list, which also suits very large dashboards. Filters saved on the dashboard itself are not included. A report without a saved position has a null layout. Fails if the dashboard is not in the project; list_dashboards has the ids.',
    {
      projectId: projectIdSchema(context),
      dashboardId: z.string().describe('The dashboard ID to retrieve'),
    },
    async ({ projectId: inputProjectId, dashboardId }) =>
      withErrorHandling(deps, async () => {
        const db = deps.db;
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const dashboard = await requireDashboard(deps, projectId, dashboardId);
        const reports = await db.report.findMany({
          where: { dashboardId, projectId },
          include: { layout: true },
        });
        const reportsWithUrls = reports.map((report) => ({
          id: report.id,
          report: canonicalReportConfig(report),
          layout: report.layout,
          dashboard_url: reportUrl(
            deps.config,
            context.organizationId,
            projectId,
            report.id
          ),
        }));

        return {
          dashboard: withDashboardUrl(
            deps.config,
            context.organizationId,
            projectId,
            dashboard
          ),
          reports: reportsWithUrls,
          layouts: reportsWithUrls.flatMap((report) =>
            report.layout ? [report.layout] : []
          ),
        };
      })
  );
}

function registerDashboardWriteTools(
  server: McpServer,
  { context, deps, dbJsonNull }: McpToolDeps
) {
  server.tool(
    'create_dashboard',
    'Creates an empty dashboard in a project and returns its id and link. Use it to start a new board; create_report then adds charts to it, one per call. Everyone with access to the project can see it. Names do not have to be unique, so calling it twice makes two dashboards: list_dashboards shows the existing ones, and update_dashboard renames one. Needs write access to the project.',
    {
      projectId: projectIdSchema(context),
      name: z.string().describe('The dashboard name'),
    },
    async ({ projectId: inputProjectId, name }) =>
      withErrorHandling(deps, async () => {
        const db = deps.db;
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const project = await getProjectById(deps, projectId);
        if (!project) {
          throw new Error('Project not found');
        }

        const dashboard = await db.dashboard.create({
          data: {
            id: await getId({ db }, 'dashboard', name),
            projectId,
            organizationId: project.organizationId,
            name,
          },
        });

        return {
          dashboard: withDashboardUrl(
            deps.config,
            context.organizationId,
            projectId,
            dashboard
          ),
          reports: [],
          layouts: [],
        };
      })
  );

  server.tool(
    'update_dashboard',
    'Renames a dashboard. Only the name changes: its reports, layout, id and links stay the same, and the old name is not kept. To change what a chart shows use update_report, and to move or resize one use update_report_layout. Fails if the dashboard is not in the project; list_dashboards has the ids. Needs write access to the project.',
    {
      projectId: projectIdSchema(context),
      dashboardId: z.string().describe('The dashboard ID to update'),
      name: z.string().describe('The new dashboard name'),
    },
    async ({ projectId: inputProjectId, dashboardId, name }) =>
      withErrorHandling(deps, async () => {
        const db = deps.db;
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        await requireDashboard(deps, projectId, dashboardId);
        const dashboard = await db.dashboard.update({
          where: { id: dashboardId },
          data: { name },
        });

        return {
          dashboard: withDashboardUrl(
            deps.config,
            context.organizationId,
            projectId,
            dashboard
          ),
        };
      })
  );

  server.tool(
    'delete_dashboard',
    'Permanently deletes a dashboard and its public share link; it cannot be undone. If the dashboard still has reports the call fails and nothing is deleted, unless forceDelete is true, which deletes those reports too. The recorded analytics data is not affected. To remove a single chart use delete_report, and to only clear chart positions use reset_dashboard_layout. Needs write access to the project.',
    {
      projectId: projectIdSchema(context),
      dashboardId: z.string().describe('The dashboard ID to delete'),
      forceDelete: z
        .boolean()
        .optional()
        .describe('Delete all reports in the dashboard before deleting it'),
    },
    async ({ projectId: inputProjectId, dashboardId, forceDelete }) =>
      withErrorHandling(deps, async () => {
        const db = deps.db;
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const dashboard = await requireDashboard(deps, projectId, dashboardId);

        try {
          await db.$transaction(async (transaction) => {
            const current = await transaction.dashboard.findFirst({
              where: { id: dashboardId, projectId },
            });
            if (!current) {
              throw new Error('Dashboard not found');
            }

            const reports = await transaction.report.findMany({
              where: { dashboardId, projectId },
              select: { id: true },
            });
            if (reports.length > 0 && !forceDelete) {
              throw new Error(
                'Cannot delete dashboard with associated reports'
              );
            }

            if (forceDelete && reports.length > 0) {
              const reportIds = reports.map((report) => report.id);
              // Layouts hold the foreign key to reports, so they go first —
              // this order stays correct even if that cascade ever changes.
              await transaction.reportLayout.deleteMany({
                where: { reportId: { in: reportIds } },
              });
              await transaction.report.deleteMany({
                where: { id: { in: reportIds } },
              });
            }

            await transaction.dashboard.delete({ where: { id: dashboardId } });
          });
        } catch (error) {
          if (
            typeof error === 'object' &&
            error !== null &&
            'code' in error &&
            error.code === 'P2003'
          ) {
            throw new Error('Cannot delete dashboard with associated reports');
          }
          if (error instanceof Error) {
            throw error;
          }
          throw new Error('Unknown error deleting dashboard');
        }

        return {
          deleted: true,
          dashboard: withDashboardUrl(
            deps.config,
            context.organizationId,
            projectId,
            dashboard
          ),
        };
      })
  );

  server.tool(
    'create_report',
    'Saves a new chart in an existing dashboard and returns its id, stored config and link, not its figures: get_report_data returns those. `series` holds the events to plot, with names as in list_event_names; a segment of "event" counts every occurrence and "user" counts unique users per interval. The rest is optional and defaults to a daily line chart of the last 30 days. A sankey chart also needs `options` with its mode, and a retention chart needs two series named "*", each with its event in an "is" filter on name. Custom properties are written as `properties.<key>` in filters and breakdowns. To copy a chart use duplicate_report, and to edit one use update_report. Every call adds another report. Needs write access to the project.',
    {
      projectId: projectIdSchema(context),
      dashboardId: z.string().describe('The dashboard ID for the new report'),
      report: reportSchema.describe('The configuration of the new report'),
    },
    async ({ projectId: inputProjectId, dashboardId, report }) =>
      withErrorHandling(deps, async () => {
        const db = deps.db;
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const dashboard = await requireDashboard(deps, projectId, dashboardId);
        const created = await db.report.create({
          data: {
            projectId: dashboard.projectId,
            dashboardId,
            ...reportData(report, dbJsonNull),
          },
        });

        return {
          report: withReportUrl(
            deps.config,
            context.organizationId,
            projectId,
            created
          ),
        };
      })
  );

  server.tool(
    'update_report',
    'Replaces the configuration of a saved report. `report` is the complete new config, not a patch: a field left out goes back to its default. get_dashboard returns the current config. The report keeps its id, dashboard, position and links, but the previous config is not kept; duplicate_report makes a copy to try changes on. To only move or resize the chart use update_report_layout. Fails if the report is not in the project. Needs write access to the project.',
    {
      projectId: projectIdSchema(context),
      reportId: z.string().uuid().describe('The report ID to update'),
      report: reportSchema.describe('The complete new configuration, which replaces the saved one'),
    },
    async ({ projectId: inputProjectId, reportId, report }) =>
      withErrorHandling(deps, async () => {
        const db = deps.db;
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        await requireReport(db, projectId, reportId);
        const updated = await db.report.update({
          where: { id: reportId },
          data: reportData(report, dbJsonNull),
        });

        return {
          report: withReportUrl(
            deps.config,
            context.organizationId,
            projectId,
            updated
          ),
        };
      })
  );

  server.tool(
    'delete_report',
    'Permanently deletes one report, with its saved position and public share link; it cannot be undone. The dashboard, its other reports and the recorded analytics data stay. To delete a whole dashboard use delete_dashboard, and to change a chart instead of removing it use update_report. Fails if the report is not in the project; list_reports has the ids. Needs write access to the project.',
    {
      projectId: projectIdSchema(context),
      reportId: z.string().uuid().describe('The report ID to delete'),
    },
    async ({ projectId: inputProjectId, reportId }) =>
      withErrorHandling(deps, async () => {
        const db = deps.db;
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        await requireReport(db, projectId, reportId);
        const deleted = await db.report.delete({ where: { id: reportId } });

        return {
          deleted: true,
          report: withReportUrl(
            deps.config,
            context.organizationId,
            projectId,
            deleted
          ),
        };
      })
  );

  server.tool(
    'duplicate_report',
    'Copies a report inside the same dashboard under the name "Copy of" plus the original name, and returns the new report with its own id. The original is not changed. The copy has the same chart config, without the saved position, the table view setting or the share link. Use it to try a variant of a chart, editing the copy with update_report. For a chart in another dashboard, or a new one from scratch, use create_report. Every call makes another copy. Needs write access to the project.',
    {
      projectId: projectIdSchema(context),
      reportId: z.string().uuid().describe('The report ID to duplicate'),
    },
    async ({ projectId: inputProjectId, reportId }) =>
      withErrorHandling(deps, async () => {
        const db = deps.db;
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const report = await requireReport(db, projectId, reportId);
        const duplicate = await db.report.create({
          data: {
            projectId: report.projectId,
            dashboardId: report.dashboardId,
            name: `Copy of ${report.name}`,
            events: report.events!,
            globalFilters: report.globalFilters ?? [],
            interval: report.interval,
            breakdowns: report.breakdowns!,
            chartType: report.chartType,
            lineType: report.lineType,
            range: report.range,
            formula: report.formula,
            previous: report.previous,
            unit: report.unit,
            metric: report.metric,
            options: report.options ?? dbJsonNull,
            visibleSeries: report.visibleSeries,
            startDate: report.startDate,
            endDate: report.endDate,
          },
        });

        return {
          report: withReportUrl(
            deps.config,
            context.organizationId,
            projectId,
            duplicate
          ),
        };
      })
  );

  server.tool(
    'update_report_layout',
    'Moves or resizes one report on its dashboard, replacing its saved position, and returns the new layout. The grid has 24 columns: x and y are the position from the top left, w and h the size, so x 12 with w 12 fills the right half. No other report\'s saved position changes; on the page, empty rows close up and overlapping charts move down. get_dashboard has the current layouts. To put a whole dashboard back to the default grid use reset_dashboard_layout, and to change what the chart shows use update_report. Needs write access to the project.',
    {
      projectId: projectIdSchema(context),
      reportId: z
        .string()
        .uuid()
        .describe('The report ID whose layout should change'),
      layout: layoutSchema.describe(
        `The report grid layout. ${GRID_DESCRIPTION}`
      ),
    },
    async ({ projectId: inputProjectId, reportId, layout }) =>
      withErrorHandling(deps, async () => {
        const db = deps.db;
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        await requireReport(db, projectId, reportId);
        return db.reportLayout.upsert({
          where: { reportId },
          create: { reportId, ...layout, gridColumns: GRID_COLUMNS },
          update: { ...layout, gridColumns: GRID_COLUMNS },
        });
      })
  );

  server.tool(
    'reset_dashboard_layout',
    'Clears the saved position and size of every report in a dashboard, which puts them back in the default two-column grid. The reports and their settings stay, but the previous arrangement cannot be recovered. Use it to tidy up a whole dashboard; to move or resize one chart use update_report_layout. Returns how many saved layouts were cleared and the dashboard link. Fails if the dashboard is not in the project. Needs write access to the project.',
    {
      projectId: projectIdSchema(context),
      dashboardId: z
        .string()
        .describe('The dashboard whose layouts should reset'),
    },
    async ({ projectId: inputProjectId, dashboardId }) =>
      withErrorHandling(deps, async () => {
        const db = deps.db;
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        await requireDashboard(deps, projectId, dashboardId);
        const result = await db.reportLayout.deleteMany({
          where: {
            report: {
              dashboardId,
              projectId,
            },
          },
        });

        return {
          dashboardId,
          count: result.count,
          dashboard_url: dashboardUrl(
            deps.config,
            context.organizationId,
            projectId,
            dashboardId
          ),
        };
      })
  );
}
