// Our own analytics count each tool call an assistant makes on the account that
// connected it, next to that account's dashboard activity (privacy policy,
// sections 2 and 4.3). Never the arguments or what came back.

import type { OpenPanel } from '@openpanel/sdk';
import type { ServiceDeps } from '../../../services';
import { selfTrackingClient } from '../../ai/src/self-tracking';
import { assistantSource } from '../../auth/auth.constants';
import type { McpAuthContext } from './auth';

const TOOL_CALLED_EVENT = 'mcp_tool_called';
const CLIENT_NAME_MAX_LENGTH = 60;
/** MCP caps tool names at 128 characters; the name comes from the caller. */
const TOOL_NAME_MAX_LENGTH = 128;

export interface ToolCallOutcome {
  tool: string;
  isError: boolean;
  durationMs: number;
}

/** Fire and forget: a lost event must never slow or fail the call. */
export function trackToolCall(
  deps: ServiceDeps,
  context: McpAuthContext,
  outcome: ToolCallOutcome
): void {
  if (context.clientType !== 'user') {
    return;
  }
  const op = selfTrackingClient(deps.config);
  if (!op) {
    return;
  }
  sendToolCall(deps, op, context, outcome).catch((err: unknown) => {
    deps.logger.warn({ err, tool: outcome.tool }, 'MCP usage event not sent');
  });
}

export async function sendToolCall(
  deps: Pick<ServiceDeps, 'db'>,
  op: Pick<OpenPanel, 'track'>,
  context: Extract<McpAuthContext, { clientType: 'user' }>,
  outcome: ToolCallOutcome
): Promise<void> {
  const client = await deps.db.oauthClient.findUnique({
    where: { clientId: context.oauthClientId },
    select: { name: true, redirectUris: true },
  });
  await op.track(TOOL_CALLED_EVENT, {
    profileId: context.userId,
    tool: outcome.tool.slice(0, TOOL_NAME_MAX_LENGTH),
    assistant: assistantSource(client?.redirectUris ?? []),
    client: client?.name?.slice(0, CLIENT_NAME_MAX_LENGTH),
    isError: outcome.isError,
    durationMs: outcome.durationMs,
  });
}
