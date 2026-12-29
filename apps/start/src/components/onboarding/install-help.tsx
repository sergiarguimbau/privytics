import { CopyIcon, MailIcon } from 'lucide-react';
import {
  getInstallSnippets,
  type SnippetContext,
} from './install-snippets';
import { installTarget } from './site-platforms';
import { BRAND } from '@/brand';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAppContext } from '@/hooks/use-app-context';
import { clipboard } from '@/utils/clipboard';
import { cn } from '@/utils/cn';
import { trackFunnel } from '@/utils/funnel-tracking';

interface Props {
  projectId: string;
  projectName: string;
  context: SnippetContext;
  /** The website of a personal link, whose owner was offered the free install. */
  site?: string;
}

const mailto = (address: string, subject: string, body: string) =>
  `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

/** The script tag only: it needs no secret, so it is safe to forward. */
function developerMessage(projectName: string, context: SnippetContext) {
  const { framework } = installTarget('code');
  const code = framework
    ? getInstallSnippets(framework, { ...context, clientSecret: null })[0]?.code
    : '';
  return `Hi,

Could you add this to ${projectName}? It is ${BRAND.name}, a cookieless web analytics tool. It goes before </head> on every page.

${code}

It loads on its own after the page and runs next to any analytics we already have, so nothing else changes. To undo it, delete these lines.

If the site sends a Content-Security-Policy, allow ${BRAND.marketingUrl} in script-src and ${context.apiUrl} in connect-src.

Guide: ${BRAND.marketingUrl}/for/script-tag`;
}

/** For whoever signed up but does not touch the site's code. */
export function InstallHelp({ projectId, projectName, context, site }: Props) {
  const { isSelfHosted } = useAppContext();
  const message = developerMessage(projectName, context);
  const track = (action: string) =>
    trackFunnel('onboarding_install_help_used', { projectId, action });

  return (
    <div className="col gap-6">
      <section className="col gap-4 rounded-xl border p-5">
        <div className="col gap-1">
          <h2 className="font-semibold text-base">
            Send it to whoever runs your website
          </h2>
          <p className="text-muted-foreground">
            Everything they need is in this message. This page tells you when
            the first visit arrives.
          </p>
        </div>
        <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-def-200 p-4 font-sans text-sm dark:bg-def-300">
          {message}
        </pre>
        <div className="row flex-wrap gap-2">
          <Button
            icon={CopyIcon}
            onClick={() => {
              clipboard(message);
              track('copy_message');
            }}
          >
            Copy message
          </Button>
          <a
            className={cn(buttonVariants({ variant: 'outline' }))}
            href={mailto('', `Add ${BRAND.name} to ${projectName}`, message)}
            onClick={() => track('email_developer')}
          >
            <MailIcon className="mr-2 size-4" />
            Send by email
          </a>
        </div>
      </section>
      {site && !isSelfHosted && (
        <section className="col gap-4 rounded-xl border p-5">
          <div className="col gap-1">
            <h2 className="font-semibold text-base">
              Or we install it with you, free
            </h2>
            <p className="text-muted-foreground">
              Tell us how {site} is built and we take you through it by email,
              step by step. No passwords needed.
            </p>
          </div>
          <a
            className={cn(buttonVariants({ variant: 'outline' }), 'self-start')}
            href={mailto(
              BRAND.senderEmail,
              `Install ${BRAND.name} on ${site}`,
              `Hi, I would like help adding ${BRAND.name} to ${site}.\n\nThe site is built with: `
            )}
            onClick={() => track('ask_us')}
          >
            <MailIcon className="mr-2 size-4" />
            Ask us to install it
          </a>
        </section>
      )}
    </div>
  );
}
