import type { ServiceDeps } from '../../../../../services';
import { getGscConnection } from '../../../../gsc/gsc.service';
import type { McpAuthContext } from '../../auth';
import { dashboardBaseUrl } from '../dashboard-links';
import { resolveProjectId, ToolRefusal } from '../shared';

/**
 * Resolve the project and refuse it when no Search Console site is connected,
 * so every gsc_* tool says so instead of answering with empty data or
 * "Not found".
 */
export async function resolveGscProjectId(
  deps: ServiceDeps,
  context: McpAuthContext,
  inputProjectId: string | undefined
): Promise<string> {
  const projectId = await resolveProjectId(deps, context, inputProjectId);
  const connection = await getGscConnection(deps, projectId);
  if (!connection?.siteUrl) {
    throw new ToolRefusal(
      `Google Search Console is not connected for this project. Connect it at ${dashboardBaseUrl(deps.config)}/${context.organizationId}/${projectId}/settings/gsc`
    );
  }
  return projectId;
}
