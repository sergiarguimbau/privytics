import { CURSOR_DOCS_MD } from '../../legal/content';
import { LegalPage } from '../../legal/legal-page';
import { pageMetadata } from '../../page-metadata';

export const metadata = pageMetadata({
  path: '/docs/cursor',
  title: 'Connect Cursor over MCP',
  description:
    'Connect Cursor, now Grok Build, to Privytics over MCP with one mcp.json entry. Sign in, ask about your analytics, set up tracking and build dashboards.',
});

export default function Page() {
  return <LegalPage content={CURSOR_DOCS_MD} signupLocation="docs-cursor" />;
}
