import { describe, expect, it, mock } from 'bun:test';
import type { ServiceDeps } from '../../../services';
import { sendToolCall } from './usage';

describe('sendToolCall', () => {
  it('counts the call on the account, with the assistant and never the arguments', async () => {
    const track = mock(
      async (_name: string, _properties?: Record<string, unknown>) => undefined
    );
    const db = {
      oauthClient: {
        findUnique: async () => ({
          name: 'ChatGPT',
          redirectUris: [
            'https://chatgpt.com/connector_platform_oauth_redirect',
          ],
        }),
      },
    } as unknown as ServiceDeps['db'];

    await sendToolCall(
      { db },
      { track },
      {
        clientType: 'user',
        userId: 'user-1',
        oauthClientId: 'client-1',
        organizationId: '',
        projectId: null,
        canWrite: false,
      },
      { tool: 'get_top_pages', isError: false, durationMs: 120 }
    );

    expect(track).toHaveBeenCalledTimes(1);
    expect(track.mock.calls[0]).toEqual([
      'mcp_tool_called',
      {
        profileId: 'user-1',
        tool: 'get_top_pages',
        assistant: 'chatgpt',
        client: 'ChatGPT',
        isError: false,
        durationMs: 120,
      },
    ]);
  });
});
