import { Link } from '@tanstack/react-router';
import { BotIcon, CopyIcon, ExternalLinkIcon } from 'lucide-react';
import { BRAND } from '@/brand';
import CopyInput from '@/components/forms/copy-input';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Button, buttonVariants } from '@/components/ui/button';
import { clipboard } from '@/utils/clipboard';
import { cn } from '@/utils/cn';
import { trackFunnel } from '@/utils/funnel-tracking';

const SERVER_NAME = 'privytics';
const PANEL = 'mcp';
const CLAUDE_CONNECTORS_URL = 'https://claude.ai/customize/connectors';
// The assistants' directories list this server and no other.
const LISTED_SERVER_URL = 'https://api.privytics.com/mcp';
const CLAUDE_LISTING_URL = 'https://claude.ai/directory/privytics';
const CHATGPT_LISTING_URL =
  'https://chatgpt.com/plugins/plugin_asdk_app_6b13719997748191bdff6164cc8d1d84';

/** What every client is given. Never with a query: tokens only travel in a header. */
export function mcpServerUrl(apiUrl: string): string {
  return `${apiUrl}/mcp`;
}

/**
 * Our listing in Claude's directory. Any other server (self-hosted, local) gets
 * Claude's "add custom connector" dialog with the name and URL filled in.
 */
export function claudeConnectorUrl(serverUrl: string): string {
  if (serverUrl === LISTED_SERVER_URL) {
    return CLAUDE_LISTING_URL;
  }
  const query = new URLSearchParams({
    modal: 'add-custom-connector',
    connectorName: BRAND.name,
    connectorUrl: serverUrl,
  });
  return `${CLAUDE_CONNECTORS_URL}?${query}`;
}

/** Our plugin in ChatGPT's directory; null for a server it does not list. */
export function chatgptPluginUrl(serverUrl: string): string | null {
  return serverUrl === LISTED_SERVER_URL ? CHATGPT_LISTING_URL : null;
}

export function claudeCodeCommand(serverUrl: string): string {
  return `claude mcp add --transport http ${SERVER_NAME} ${serverUrl}`;
}

/**
 * Assistants can sign in only when the API is at the root of its address. A
 * self-hosted install serves it under /api, so there they need a token.
 */
export function canSignInOverMcp(apiUrl: string): boolean {
  return new URL(apiUrl).pathname === '/';
}

interface Props {
  projectId: string;
  organizationId: string;
  apiUrl: string;
  /** Token of the project's read-only MCP client; null once the session that created it is gone. */
  mcpToken: string | null;
}

/** The MCP server URL and the quickest documented route into each assistant. */
export function McpConnect({
  projectId,
  organizationId,
  apiUrl,
  mcpToken,
}: Props) {
  const serverUrl = mcpServerUrl(apiUrl);
  const chatgptUrl = chatgptPluginUrl(serverUrl);
  const canSignIn = canSignInOverMcp(apiUrl);

  const track = (host: string, kind: string) =>
    trackFunnel('onboarding_mcp_connect_clicked', { projectId, host, kind });

  return (
    <Accordion
      className="rounded-xl border"
      collapsible
      onValueChange={(value) =>
        trackFunnel('onboarding_mcp_connect_toggled', {
          projectId,
          open: value === PANEL,
          hadToken: Boolean(mcpToken),
        })
      }
      type="single"
    >
      <AccordionItem className="border-b-0" value={PANEL}>
        <AccordionTrigger className="gap-4 rounded-xl p-5 text-left">
          <span className="col gap-1.5">
            <span className="row items-center gap-2">
              <BotIcon className="shrink-0 text-muted-foreground" size={16} />
              <span className="font-semibold text-base">
                Connect an AI assistant
              </span>
            </span>
            <span className="font-normal text-muted-foreground text-sm">
              Connect {canSignIn ? 'Claude, ChatGPT' : 'Claude Code'}, Cursor or
              another assistant over MCP and ask it questions instead of
              building reports.
            </span>
          </span>
        </AccordionTrigger>
        <AccordionContent className="col gap-4 px-5 pb-5">
          {canSignIn && (
            <ul className="col divide-y">
              <li className="row items-center justify-between gap-3 py-2.5">
                <div className="col">
                  <span className="font-medium text-sm">Claude</span>
                  <span className="text-muted-foreground text-xs">
                    Web and Desktop
                  </span>
                </div>
                <a
                  className={cn(
                    buttonVariants({ variant: 'outline', size: 'sm' })
                  )}
                  href={claudeConnectorUrl(serverUrl)}
                  onClick={() => track('claude', 'connector')}
                  rel="noreferrer"
                  target="_blank"
                >
                  <ExternalLinkIcon className="mr-1.5 size-3.5" />
                  Add to Claude
                </a>
              </li>
              <li className="row items-center justify-between gap-3 py-2.5">
                <div className="col">
                  <span className="font-medium text-sm">Claude Code</span>
                  <span className="text-muted-foreground text-xs">
                    One command, then /mcp
                  </span>
                </div>
                <Button
                  icon={CopyIcon}
                  onClick={() => {
                    track('claude-code', 'command');
                    clipboard(
                      claudeCodeCommand(serverUrl),
                      'Run it in your terminal, then /mcp in Claude Code to sign in'
                    );
                  }}
                  size="sm"
                  variant="outline"
                >
                  Copy command
                </Button>
              </li>
              {chatgptUrl && (
                <li className="row items-center justify-between gap-3 py-2.5">
                  <div className="col">
                    <span className="font-medium text-sm">ChatGPT</span>
                    <span className="text-muted-foreground text-xs">
                      Also adds it to Codex
                    </span>
                  </div>
                  <a
                    className={cn(
                      buttonVariants({ variant: 'outline', size: 'sm' })
                    )}
                    href={chatgptUrl}
                    onClick={() => track('chatgpt', 'plugin')}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <ExternalLinkIcon className="mr-1.5 size-3.5" />
                    Add to ChatGPT
                  </a>
                </li>
              )}
            </ul>
          )}
          <CopyInput
            label={
              canSignIn
                ? `${chatgptUrl ? '' : 'ChatGPT, '}Cursor, VS Code and others: server URL`
                : 'Server URL'
            }
            onCopy={() => track('other', 'url')}
            value={serverUrl}
          />
          {canSignIn && (
            <p className="text-muted-foreground text-sm">
              You sign in to {BRAND.name} and approve the connection in your
              browser.
            </p>
          )}
          <details className="text-sm" open={!canSignIn}>
            <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
              {canSignIn ? 'Advanced: API token' : 'API token'}
            </summary>
            <div className="col gap-3 pt-3">
              {mcpToken ? (
                <>
                  <p className="text-muted-foreground">
                    {canSignIn && 'For clients that cannot sign in. '}
                    Send it as an{' '}
                    <code>Authorization: Bearer</code> header; it only reads
                    this project.
                  </p>
                  <CopyInput
                    label="MCP token"
                    onCopy={() =>
                      trackFunnel('onboarding_credentials_copied', {
                        projectId,
                        what: 'mcpToken',
                      })
                    }
                    value={mcpToken}
                  />
                </>
              ) : (
                <p className="text-muted-foreground">
                  The MCP token was shown once, when the project was created.
                  Create another MCP client in Settings → MCP if you need one.
                </p>
              )}
            </div>
          </details>
          <Link
            className="self-start text-muted-foreground text-sm underline-offset-4 hover:text-foreground hover:underline"
            onClick={() =>
              trackFunnel('onboarding_mcp_settings_clicked', {
                projectId,
                hadToken: Boolean(mcpToken),
              })
            }
            params={{ organizationId, projectId }}
            to="/$organizationId/$projectId/settings/mcp"
          >
            All options in Settings → MCP
          </Link>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
