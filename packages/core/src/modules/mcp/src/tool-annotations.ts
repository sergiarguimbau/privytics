/**
 * Title and behaviour hints for every MCP tool. `createMcpServer` applies them
 * at registration and refuses a tool that has no entry here. The hints describe
 * a tool to the client; they authorize nothing.
 */
export interface ToolAnnotation {
  title: string;
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint?: boolean;
}

const read = (title: string): ToolAnnotation => ({
  title,
  readOnlyHint: true,
  destructiveHint: false,
});

export const TOOL_ANNOTATIONS: Record<string, ToolAnnotation> = {
  get_account: read('Get connected account'),
  list_projects: read('List projects'),
  get_dashboard_urls: read('Get dashboard links'),
  get_dashboard: read('Get dashboard'),
  list_dashboards: read('List dashboards'),
  list_reports: read('List reports'),
  get_report_data: read('Get report data'),
  list_event_names: read('List event names'),
  list_event_properties: read('List event properties'),
  get_event_property_values: read('Get property values'),
  query_events: read('Query events'),
  query_sessions: read('Query sessions'),
  find_profiles: read('Find user profiles'),
  get_profile: read('Get user profile'),
  get_profile_sessions: read('Get profile sessions'),
  get_profile_metrics: read('Get profile metrics'),
  list_group_types: read('List group types'),
  find_groups: read('Find groups'),
  get_group: read('Get group'),
  get_analytics_overview: read('Get analytics overview'),
  get_rolling_active_users: read('Get rolling active users'),
  get_weekly_retention_series: read('Get weekly retention'),
  get_top_pages: read('Get top pages'),
  get_entry_exit_pages: read('Get entry and exit pages'),
  get_page_performance: read('Get page performance'),
  get_page_conversions: read('Get page conversions'),
  get_top_referrers: read('Get top referrers'),
  get_country_breakdown: read('Get location breakdown'),
  get_device_breakdown: read('Get device breakdown'),
  get_funnel: read('Get funnel'),
  get_retention_cohort: read('Get retention cohort'),
  get_user_last_seen_distribution: read('Get last-seen distribution'),
  get_user_flow: read('Get user flow'),
  gsc_get_overview: read('Search Console overview'),
  gsc_get_top_pages: read('Search Console top pages'),
  gsc_get_page_details: read('Search Console page details'),
  gsc_get_top_queries: read('Search Console top queries'),
  gsc_get_query_opportunities: read('Search Console query opportunities'),
  gsc_get_query_details: read('Search Console query details'),
  gsc_get_cannibalization: read('Search Console keyword cannibalization'),
  get_install_snippet: read('Get install snippet'),
  check_events: read('Check incoming events'),

  // Creating is an additive update, so it is not destructive per the spec.
  create_dashboard: {
    title: 'Create dashboard',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
  },
  update_dashboard: {
    title: 'Rename dashboard',
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
  },
  delete_dashboard: {
    title: 'Delete dashboard',
    readOnlyHint: false,
    destructiveHint: true,
  },
  create_report: {
    title: 'Create report',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
  },
  update_report: {
    title: 'Update report',
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
  },
  delete_report: {
    title: 'Delete report',
    readOnlyHint: false,
    destructiveHint: true,
  },
  duplicate_report: {
    title: 'Duplicate report',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
  },
  update_report_layout: {
    title: 'Update report layout',
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
  },
  reset_dashboard_layout: {
    title: 'Reset dashboard layout',
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
  },
  // Users only, and not behind the read-only guard: it checks admin itself.
  create_project: {
    title: 'Create project',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
  },
};
