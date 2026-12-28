import { CLAUDE_DOCS_MD } from '../../legal/content';
import { LegalPage } from '../../legal/legal-page';
import { pageMetadata } from '../../page-metadata';

export const metadata = pageMetadata({
  path: '/docs/claude',
  title: 'Connect Claude and Claude Code over MCP',
  description:
    'Connect Claude and Claude Code to Privytics over MCP. Sign in with your account, ask questions about your analytics, set up tracking and build dashboards.',
});

export default function Page() {
  return <LegalPage content={CLAUDE_DOCS_MD} signupLocation="docs-claude" />;
}
