import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { CoreConfig } from '../../../../config';
import {
  type McpToolDeps,
  projectIdSchema,
  resolveProjectId,
  withErrorHandling,
} from './shared';

const DEFAULT_DASHBOARD_URL = 'https://app.privytics.com';
const TRAILING_SLASH = /\/$/;

export function dashboardBaseUrl(config: CoreConfig) {
  return (config.dashboardUrl || DEFAULT_DASHBOARD_URL).replace(
    TRAILING_SLASH,
    ''
  );
}

export function profileUrl(
  config: CoreConfig,
  organizationId: string,
  projectId: string,
  profileId: string
) {
  return `${dashboardBaseUrl(config)}/${organizationId}/${projectId}/profiles/${profileId}`;
}

export function sessionUrl(
  config: CoreConfig,
  organizationId: string,
  projectId: string,
  sessionId: string
) {
  return `${dashboardBaseUrl(config)}/${organizationId}/${projectId}/sessions/${sessionId}`;
}

export function registerDashboardLinkTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'get_dashboard_urls',
    'Builds links to a project\'s pages in the Privytics web dashboard: overview, realtime, events, sessions, profiles, pages, insights, dashboards and a new report. Pass a profile, session, dashboard or report id to add a direct link to it. Use it when someone wants to open a view in the browser; it returns URLs only, not the data behind them. The ids are not checked, so a wrong one still gives a link, and opening a link requires signing in to Privytics with access to the project.',
    {
      projectId: projectIdSchema(context),
      profileId: z
        .string()
        .optional()
        .describe('Profile ID to get a direct link to that profile'),
      sessionId: z
        .string()
        .optional()
        .describe('Session ID to get a direct link to that session'),
      dashboardId: z
        .string()
        .optional()
        .describe('Dashboard ID to get a direct link to that dashboard'),
      reportId: z
        .string()
        .optional()
        .describe('Report ID to get a direct link to that report'),
    },
    async ({
      projectId: inputProjectId,
      profileId,
      sessionId,
      dashboardId,
      reportId,
    }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        // Every segment below is caller data — a project or profile id can
        // contain `/`, `?` or `#` and would otherwise change what the URL
        // points at.
        const segment = encodeURIComponent;
        const base = `${dashboardBaseUrl(deps.config)}/${segment(context.organizationId)}/${segment(projectId)}`;

        const urls: Record<string, string> = {
          overview: base,
          events: `${base}/events`,
          profiles: `${base}/profiles`,
          sessions: `${base}/sessions`,
          dashboards: `${base}/dashboards`,
          reports: `${base}/reports`,
          realtime: `${base}/realtime`,
          pages: `${base}/pages`,
          insights: `${base}/insights`,
        };
        // The public demo leaves this page out.
        if (context.clientType === 'user' && context.isSample) {
          delete urls.insights;
        }

        if (profileId) {
          urls.profile = `${base}/profiles/${segment(profileId)}`;
        }
        if (sessionId) {
          urls.session = `${base}/sessions/${segment(sessionId)}`;
        }
        if (dashboardId) {
          urls.dashboard = `${base}/dashboards/${segment(dashboardId)}`;
        }
        if (reportId) {
          urls.report = `${base}/reports/${segment(reportId)}`;
        }

        return urls;
      })
  );
}
