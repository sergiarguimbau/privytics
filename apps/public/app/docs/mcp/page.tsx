import { MCP_CLIENTS_DOCS_MD } from '../../legal/content';
import { LegalPage } from '../../legal/legal-page';
import { pageMetadata } from '../../page-metadata';

export const metadata = pageMetadata({
  path: '/docs/mcp',
  title: 'Analytics MCP server for Claude, ChatGPT, Cursor and VS Code',
  description:
    'Ask Claude, ChatGPT or Cursor about your traffic, funnels and users, or let them install tracking for you. Sign in with your account, no key to copy. Free plan.',
});

export default function Page() {
  return <LegalPage content={MCP_CLIENTS_DOCS_MD} signupLocation="docs-mcp" />;
}
