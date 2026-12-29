import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { McpAuthContext } from '../auth';
import { type McpToolDeps, withErrorHandling } from './shared';

/** The shape OpenAI asks of the tool that says whose connection it is. */
const accountSchema = {
  id: z.string().min(1).describe('Account ID. It never changes.'),
  nickname: z
    .string()
    .optional()
    .describe('Name of the first workspace of the account'),
};

/**
 * ChatGPT asks each connection which account it belongs to right after
 * connecting. Without a tool marked for it, it tried `get_profile`, which here
 * is about a visitor, and got two errors. No name or email: the id is enough.
 */
export function registerAccountTool(
  server: McpServer,
  { deps }: McpToolDeps,
  context: Extract<McpAuthContext, { clientType: 'user' }>
) {
  const tool = server.tool(
    'get_account',
    'Returns the Privytics account this connection signs in with: its id, which never changes, and the name of its first workspace. Use it to tell connected accounts apart. It holds no analytics; list_projects returns the workspaces and projects of the account.',
    {},
    async () => {
      let account: { id: string; nickname?: string } | undefined;
      const answer = await withErrorHandling(deps, async () => {
        const member = await deps.db.member.findFirst({
          where: { userId: context.userId },
          orderBy: { createdAt: 'asc' },
          select: { organization: { select: { name: true } } },
        });
        account = {
          id: context.userId,
          ...(member && { nickname: member.organization.name }),
        };
        return account;
      });
      return { ...answer, structuredContent: account };
    }
  );
  tool.update({
    outputSchema: accountSchema,
    _meta: { 'openai/profile': true },
  });
}
