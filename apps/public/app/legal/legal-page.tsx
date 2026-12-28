import Markdown from 'react-markdown';
import { MarkdownLink } from '../markdown-link';
import { SignupStrip } from '../signup-strip';
import { SiteFooter } from '../site-footer';
import remarkGfm from 'remark-gfm';

export function LegalPage({
  content,
  signupLocation,
}: {
  content: string;
  /** Set on guides, where a reader may not have an account yet. Never on legal texts. */
  signupLocation?: string;
}) {
  return (
    <div className="legal">
      <header className="legal-nav">
        <a className="brand" href="/">
          <img alt="Privytics logo" src="/logo.svg" />
          Privytics
        </a>
        <a className="legal-back" href="/">
          Back to home
        </a>
      </header>
      <main className="legal-prose">
        {signupLocation ? <SignupStrip location={signupLocation} /> : null}
        <Markdown components={{ a: MarkdownLink }} remarkPlugins={[remarkGfm]}>
          {content}
        </Markdown>
      </main>
      <SiteFooter />
    </div>
  );
}
