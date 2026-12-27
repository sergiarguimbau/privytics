import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  findProfilesCore,
  getProfileSessionsCore,
  getProfileWithEvents,
} from '../../../../profile/profile.service';
import { dashboardBaseUrl, profileUrl } from '../dashboard-links';
import {
  type McpToolDeps,
  projectIdSchema,
  resolveProjectId,
  table,
  withErrorHandling,
  zLimit,
} from '../shared';
import { EVENT_COLUMNS_DEFAULT, SESSION_COLUMNS_DEFAULT } from './columns';

const DEFAULT_PROFILE_LIMIT = 20;
const MAX_PROFILE_LIMIT = 100;
const DEFAULT_EVENT_LIMIT = 20;
const DEFAULT_SESSION_LIMIT = 20;

// findProfilesCore returns the raw ClickHouse row, which is snake_case —
// unlike getGroupMemberProfiles, which returns the camelCase service shape.
const PROFILE_COLUMNS = [
  'id',
  'first_name',
  'last_name',
  'email',
  'created_at',
  'last_seen_at',
  'is_external',
] as const;

export function registerProfileTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'find_profiles',
    `Finds the people (profiles) of a project by name, email, location, device, days without activity, number of sessions or an event they have performed. Filters are combined with AND; without any it returns the ${DEFAULT_PROFILE_LIMIT} newest profiles. Each row has the id, name, email, and created and last seen dates; is_external is false for anonymous visitors. Use it to get the profileId for get_profile, get_profile_sessions and get_profile_metrics. To count active or lapsed users instead of listing them, use get_rolling_active_users or get_user_last_seen_distribution. A profile link is the returned \`profile_url_template\` with the profile \`id\` in place of {id}.`,
    {
      projectId: projectIdSchema(context),
      name: z
        .string()
        .optional()
        .describe(
          'Partial match on first name, last name, email or profile ID, ignoring case (e.g. "Carl")'
        ),
      email: z.string().optional().describe('Partial email match'),
      country: z
        .string()
        .optional()
        .describe('Filter by ISO 3166-1 alpha-2 country code (e.g. US, SE)'),
      city: z.string().optional().describe('Filter by city name'),
      device: z
        .string()
        .optional()
        .describe('Filter by device type (desktop, mobile, tablet)'),
      browser: z.string().optional().describe('Filter by browser name'),
      inactiveDays: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe(
          'Return only profiles with no activity (events) in the last N days. E.g. 14 = inactive for 2+ weeks.'
        ),
      minSessions: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Return only profiles with at least N total sessions'),
      performedEvent: z
        .string()
        .optional()
        .describe(
          'Return only profiles that have performed this event at least once (e.g. "purchase", "sign_up")'
        ),
      sortOrder: z
        .enum(['asc', 'desc'])
        .default('desc')
        .optional()
        .describe(
          'Sort direction for created_at (default: desc = newest first)'
        ),
      limit: zLimit(DEFAULT_PROFILE_LIMIT, MAX_PROFILE_LIMIT),
    },
    async ({ projectId: inputProjectId, ...input }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const take = input.limit ?? DEFAULT_PROFILE_LIMIT;
        const profiles = await findProfilesCore(deps, {
          ...input,
          projectId,
          limit: take + 1,
        });
        return {
          // One template instead of a ~90-character absolute URL on every row.
          profile_url_template: `${dashboardBaseUrl(deps.config)}/${context.organizationId}/${projectId}/profiles/{id}`,
          ...table(profiles.slice(0, take), {
            limit: take,
            columns: PROFILE_COLUMNS,
            sortedBy: 'created_at',
            unit: 'profiles',
            moreAvailable: profiles.length > take,
          }),
        };
      })
  );

  server.tool(
    'get_profile',
    `Returns one person's profile: name, email, stored properties such as country and device, created and last seen dates and a dashboard link, plus their latest events, newest first (${DEFAULT_EVENT_LIMIT} by default). Use it to see who someone is and what they did last. For lifetime totals use get_profile_metrics, and for visits use get_profile_sessions. It takes an exact profile id, and an unknown one returns an error; find_profiles searches by name or email.`,
    {
      projectId: projectIdSchema(context),
      profileId: z.string().describe('The profile ID to look up'),
      eventLimit: zLimit(DEFAULT_EVENT_LIMIT, 100),
    },
    async ({ projectId: inputProjectId, profileId, eventLimit }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const take = eventLimit ?? DEFAULT_EVENT_LIMIT;
        const result = await getProfileWithEvents(
          deps,
          projectId,
          profileId,
          take
        );
        if (!result.profile) {
          return { error: 'Profile not found', profileId };
        }
        return {
          profile: result.profile,
          dashboard_url: profileUrl(
            deps.config,
            context.organizationId,
            projectId,
            profileId
          ),
          recent_events: table(result.recent_events, {
            limit: take,
            columns: EVENT_COLUMNS_DEFAULT,
            sortedBy: 'created_at desc',
            unit: 'events',
          }),
        };
      })
  );

  server.tool(
    'get_profile_sessions',
    `Lists one person's visits, newest first and without a date limit, with duration in milliseconds, page views, entry and exit page, country, device and referrer (${DEFAULT_SESSION_LIMIT} by default). Use it to follow how a known user comes back. To filter visits by date or source, or across people, use query_sessions; for totals use get_profile_metrics. Visits from before the person was first identified belong to a separate anonymous profile. An unknown profile id returns an empty table, not an error; find_profiles has the ids.`,
    {
      projectId: projectIdSchema(context),
      profileId: z.string().describe('The profile ID to fetch sessions for'),
      limit: zLimit(DEFAULT_SESSION_LIMIT, 100),
    },
    async ({ projectId: inputProjectId, profileId, limit }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const take = limit ?? DEFAULT_SESSION_LIMIT;
        const sessions = await getProfileSessionsCore(
          deps,
          projectId,
          profileId,
          take + 1
        );
        return {
          profileId,
          dashboard_url: profileUrl(
            deps.config,
            context.organizationId,
            projectId,
            profileId
          ),
          session_url_template: `${dashboardBaseUrl(deps.config)}/${context.organizationId}/${projectId}/sessions/{id}`,
          ...table(sessions.slice(0, take), {
            limit: take,
            columns: SESSION_COLUMNS_DEFAULT,
            sortedBy: 'created_at desc',
            unit: 'sessions',
            moreAvailable: sessions.length > take,
          }),
        };
      })
  );
}
