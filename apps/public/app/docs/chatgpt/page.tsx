import { CHATGPT_DOCS_MD } from '../../legal/content';
import { LegalPage } from '../../legal/legal-page';
import { pageMetadata } from '../../page-metadata';

export const metadata = pageMetadata({
  path: '/docs/chatgpt',
  title: 'Connect ChatGPT and Codex over MCP',
  description:
    'Connect ChatGPT or Codex to Privytics over MCP. Sign in with your account, ask questions about your analytics and build dashboards and reports.',
});

export default function Page() {
  return <LegalPage content={CHATGPT_DOCS_MD} signupLocation="docs-chatgpt" />;
}
