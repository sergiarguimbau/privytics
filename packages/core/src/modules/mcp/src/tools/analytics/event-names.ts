import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { getTopEventNames } from '../../../../event/event.service';
import {
  type McpToolDeps,
  projectIdSchema,
  resolveProjectId,
  withErrorHandling,
} from '../shared';

export function registerEventNameTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'list_event_names',
    'Lists up to 50 event names, the ones a project has recorded most often over its whole history, most frequent first. Use it to get the exact, case-sensitive names that get_funnel, get_user_flow, get_page_conversions and query_events take. It returns names without counts, and the list may be up to 10 minutes old. Rarer events are left out but still work in those tools. For the properties an event carries use list_event_properties, and for the events themselves use query_events.',
    {
      projectId: projectIdSchema(context),
    },
    async ({ projectId: inputProjectId }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const names = await getTopEventNames(deps, projectId);
        return { event_names: names };
      })
  );
}
