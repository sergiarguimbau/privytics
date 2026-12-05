import { MCP_CLIENTS_DOCS_MD } from '../../legal/content';
import { LegalPage } from '../../legal/legal-page';
import { pageMetadata } from '../../page-metadata';

export const metadata = pageMetadata({
  path: '/docs/mcp',
  title: 'Connect VS Code, OpenCode and other MCP clients',
  description:
    'Connect VS Code, OpenCode or any MCP client to Privytics. Sign in with your account or use an API token, ask about your analytics and build dashboards.',
});

export default function Page() {
  return <LegalPage content={MCP_CLIENTS_DOCS_MD} />;
}
