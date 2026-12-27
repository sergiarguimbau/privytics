import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { getFunnelCore } from '../../../../chart/funnel.service';
import {
  type McpToolDeps,
  projectIdSchema,
  resolveDateRange,
  resolveProjectId,
  withErrorHandling,
  zDateRange,
} from '../shared';

export function registerFunnelTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'get_funnel',
    'Measures how many visits get through an ordered list of 2 to 10 events, such as a sign-up or a checkout, with the conversion from the first step and the share lost between each step and the next. Use it when the steps are known; to discover what people do before or after an event use get_user_flow, and to compare pages by one goal use get_page_conversions. It counts sessions, or people across visits with groupBy "profile_id", and the result labels either count `users`. All steps have to happen within `windowHours`, 24 by default, and other events may happen between them. Names are case-sensitive, and a wrong one counts 0; list_event_names has the common ones. Defaults to the last 30 days.',
    {
      projectId: projectIdSchema(context),
      ...zDateRange,
      steps: z
        .array(z.string())
        .min(2)
        .max(10)
        .describe(
          'Ordered list of event names forming the funnel steps (minimum 2, maximum 10)'
        ),
      windowHours: z
        .number()
        .min(1)
        .max(720)
        .default(24)
        .optional()
        .describe(
          'Time window in hours within which all steps must occur (default: 24 hours)'
        ),
      groupBy: z
        .enum(['session_id', 'profile_id'])
        .default('session_id')
        .optional()
        .describe(
          '"session_id" counts within-session completions, "profile_id" counts cross-session completions (default: session_id)'
        ),
    },
    async ({
      projectId: inputProjectId,
      startDate: sd,
      endDate: ed,
      steps,
      windowHours,
      groupBy,
    }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const { startDate, endDate } = resolveDateRange(sd, ed);
        return getFunnelCore(deps, {
          projectId,
          startDate,
          endDate,
          steps,
          windowHours,
          groupBy,
        });
      })
  );
}
