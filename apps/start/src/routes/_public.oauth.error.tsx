import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { AuthHeading } from '@/components/auth/auth-shell';
import { Button } from '@/components/ui/button';
import {
  OAUTH_LINK_EXPIRED,
  OAUTH_LINK_EXPIRED_MESSAGE,
} from '@/integrations/auth/oauth-query';
import { createTitle } from '@/utils/title';

// Privytics: where an OAuth authorize request (Claude connecting to the MCP)
// ends when it cannot continue. Under `_public`, so a signed-in user sees it
// too. Fixed copy only: whoever built the request wrote its description.

export const Route = createFileRoute('/_public/oauth/error')({
  head: () => ({
    meta: [
      { title: createTitle('Connection failed') },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  validateSearch: z.object({ error: z.string().optional() }),
  component: OAuthErrorPage,
});

function OAuthErrorPage() {
  const { error } = Route.useSearch();
  const expired = error === OAUTH_LINK_EXPIRED;
  return (
    <div className="col w-full gap-8">
      <AuthHeading
        description={
          expired
            ? OAUTH_LINK_EXPIRED_MESSAGE
            : 'Start again from the app you were connecting.'
        }
        title={
          expired
            ? 'This link has expired'
            : 'This connection request is not valid'
        }
      />
      <Button asChild size="xl">
        <a href="/">Go to Privytics</a>
      </Button>
    </div>
  );
}
