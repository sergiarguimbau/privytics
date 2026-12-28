import { createFileRoute } from '@tanstack/react-router';
import { ExternalLinkIcon, PlusIcon } from 'lucide-react';
import { BRAND } from '@/brand';
import CopyInput from '@/components/forms/copy-input';
import {
  canSignInOverMcp,
  chatgptPluginUrl,
  claudeCodeCommand,
  claudeConnectorUrl,
  mcpServerUrl,
} from '@/components/onboarding/mcp-connect';
import Syntax from '@/components/syntax';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAppContext } from '@/hooks/use-app-context';
import { pushModal } from '@/modals';
import { cn } from '@/utils/cn';

export const Route = createFileRoute(
  '/_app/$organizationId/$projectId/settings/_tabs/mcp'
)({
  component: Component,
});

const TOKEN_PLACEHOLDER = 'BASE64_TOKEN';
const MCP_DOCS_URL = `${BRAND.docsUrl}/mcp`;
const CHATGPT_DOCS_URL = `${BRAND.docsUrl}/chatgpt`;
const CURSOR_DOCS_URL = `${BRAND.docsUrl}/cursor`;

function Component() {
  const { apiUrl } = useAppContext();
  const serverUrl = mcpServerUrl(apiUrl);
  const chatgptUrl = chatgptPluginUrl(serverUrl);
  const canSignIn = canSignInOverMcp(apiUrl);
  const headerConfig = JSON.stringify(
    {
      url: serverUrl,
      headers: { Authorization: `Bearer ${TOKEN_PLACEHOLDER}` },
    },
    null,
    2
  );

  return (
    <div className="col gap-6">
      <div className="col gap-2">
        <h2 className="font-semibold text-lg">MCP Server</h2>
        <p className="text-muted-foreground text-sm">
          {canSignIn ? (
            <>
              Connect Claude, ChatGPT, Cursor or any other MCP client to your{' '}
              {BRAND.name} data. You sign in with your {BRAND.name} account and
              approve the connection, and the assistant sees the projects you
              see.
            </>
          ) : (
            <>
              Connect Claude Code, Cursor or any other MCP client that can send
              a token to your {BRAND.name} data.
            </>
          )}{' '}
          Most of its tools read (events, sessions, profiles, funnels, retention
          and more); others create, edit and delete dashboards and reports where
          you have write access.
        </p>
      </div>

      <CopyInput label="Server URL" value={serverUrl} />

      {canSignIn && (
        <div className="col gap-2">
          <div className="font-medium">Connect your AI client</div>
          <div className="col divide-y rounded-lg border">
            <section className="col gap-3 p-4">
              <h3 className="font-medium text-sm">Claude (web and Desktop)</h3>
              <p className="text-muted-foreground text-sm">
                Opens {BRAND.name} in Claude. Connect it, then sign in and approve
                the connection.
              </p>
              <a
                className={cn(
                  buttonVariants({ variant: 'outline' }),
                  'self-start'
                )}
                href={claudeConnectorUrl(serverUrl)}
                rel="noreferrer"
                target="_blank"
              >
                <ExternalLinkIcon className="mr-2 h-4 w-4" />
                Add to Claude
              </a>
            </section>
            <section className="col gap-3 p-4">
              <h3 className="font-medium text-sm">Claude Code</h3>
              <Syntax
                className="border"
                code={claudeCodeCommand(serverUrl)}
                language="bash"
                wrapLines
              />
              <p className="text-muted-foreground text-sm">
                Then run <code>/mcp</code> in Claude Code and choose{' '}
                <code>privytics</code> to sign in.
              </p>
            </section>
            <section className="col gap-3 p-4">
              <h3 className="font-medium text-sm">ChatGPT</h3>
              {chatgptUrl ? (
                <p className="text-muted-foreground text-sm">
                  Opens {BRAND.name} in ChatGPT's plugin directory. Click{' '}
                  <strong>Connect</strong>, then sign in and approve the
                  connection.
                </p>
              ) : (
                <p className="text-muted-foreground text-sm">
                  In ChatGPT, open <strong>Plugins</strong>, click the plus
                  button, then <strong>Add custom MCP server</strong>. Paste the
                  server URL above, choose OAuth, select{' '}
                  <strong>Create as a plugin</strong> and sign in. The guide has
                  every step.
                </p>
              )}
              <div className="row flex-wrap gap-2">
                {chatgptUrl && (
                  <a
                    className={buttonVariants({ variant: 'outline' })}
                    href={chatgptUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <ExternalLinkIcon className="mr-2 h-4 w-4" />
                    Add to ChatGPT
                  </a>
                )}
                <a
                  className={buttonVariants({ variant: 'outline' })}
                  href={CHATGPT_DOCS_URL}
                  rel="noreferrer"
                  target="_blank"
                >
                  <ExternalLinkIcon className="mr-2 h-4 w-4" />
                  ChatGPT guide
                </a>
              </div>
            </section>
            <section className="col gap-3 p-4">
              <h3 className="font-medium text-sm">Cursor, VS Code and others</h3>
              <p className="text-muted-foreground text-sm">
                Add the server URL above as a remote (HTTP) MCP server. The client
                opens your browser to sign in.
              </p>
              <div className="row flex-wrap gap-2">
                <a
                  className={buttonVariants({ variant: 'outline' })}
                  href={CURSOR_DOCS_URL}
                  rel="noreferrer"
                  target="_blank"
                >
                  <ExternalLinkIcon className="mr-2 h-4 w-4" />
                  Cursor guide
                </a>
                <a
                  className={buttonVariants({ variant: 'outline' })}
                  href={MCP_DOCS_URL}
                  rel="noreferrer"
                  target="_blank"
                >
                  <ExternalLinkIcon className="mr-2 h-4 w-4" />
                  VS Code, OpenCode and others
                </a>
              </div>
            </section>
          </div>
        </div>
      )}

      <div className="col gap-3 rounded-lg border bg-def-200 p-4">
        <div className="col gap-1">
          <div className="font-medium">
            {canSignIn ? 'Advanced: API token' : 'Connect with a token'}
          </div>
          <p className="text-muted-foreground text-sm">
            {canSignIn && 'For scripts and clients that cannot sign in. '}
            Create a{' '}
            <code>read</code> or <code>root</code> client and send{' '}
            <code>base64(clientId:clientSecret)</code> in an{' '}
            <code>Authorization: Bearer</code> header, in place of{' '}
            <code>{TOKEN_PLACEHOLDER}</code>. A read client's token only reads;
            a root client's token can also create, edit and delete dashboards
            and reports, so treat it as write access.
          </p>
        </div>
        <Syntax
          className="border"
          code={headerConfig}
          language="json"
          wrapLines
        />
        {!canSignIn && (
          <Syntax
            className="border"
            code={`${claudeCodeCommand(serverUrl)} --header "Authorization: Bearer ${TOKEN_PLACEHOLDER}"`}
            language="bash"
            wrapLines
          />
        )}
        <div>
          <Button
            icon={PlusIcon}
            onClick={() => pushModal('AddClient', { type: 'read' })}
          >
            Create MCP client
          </Button>
        </div>
      </div>

      <a
        className={cn(buttonVariants({ variant: 'outline' }), 'self-start')}
        href={MCP_DOCS_URL}
        rel="noreferrer"
        target="_blank"
      >
        <ExternalLinkIcon className="mr-2 h-4 w-4" />
        Read the MCP docs
      </a>
    </div>
  );
}
