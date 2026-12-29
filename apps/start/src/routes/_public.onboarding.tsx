import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, redirect, useLocation } from '@tanstack/react-router';
import { AlertCircleIcon, CheckIcon, MailOpenIcon } from 'lucide-react';
import { useEffect } from 'react';
import { z } from 'zod';
import { AuthHeading } from '@/components/auth/auth-shell';
import { Or } from '@/components/auth/or';
import { SignInOAuth } from '@/components/auth/sign-in-oauth';
import { SignUpEmailForm } from '@/components/auth/sign-up-email-form';
import FullPageLoadingState from '@/components/full-page-loading-state';
import { useAppContext } from '@/hooks/use-app-context';
import { signedOAuthSearch } from '@/integrations/auth/oauth-query';
import { useTRPC } from '@/integrations/trpc/react';
import { trackFunnel } from '@/utils/funnel-tracking';
import { zPersonalLink } from '@/utils/personal-link';
import { isSignedIn } from '@/utils/route-session';
import { createEntityTitle, PAGE_TITLES } from '@/utils/title';

const validateSearch = zPersonalLink.extend({
  inviteId: z.string().optional(),
});

const PERSONAL_POINTS = [
  'Runs next to Google Analytics or whatever you use now, so you can compare both.',
  'One snippet to paste. If you would rather not, we install it with you, free.',
  'Not for you? Delete the snippet and everything is as it was.',
];
export const Route = createFileRoute('/_public/onboarding')({
  head: () => ({
    meta: [
      { title: createEntityTitle('Create an account', PAGE_TITLES.ONBOARDING) },
      { name: 'robots', content: 'noindex, follow' },
    ],
  }),
  beforeLoad: async ({ context, search, location }) => {
    // Privytics: inside an authorize request, as on /login.
    const oauthSearch = signedOAuthSearch(location);
    if (!oauthSearch && (await isSignedIn(context))) {
      // A signed-in user opening an invite link accepts it explicitly there.
      if (search.inviteId) {
        throw redirect({
          to: '/invite/$inviteId',
          params: { inviteId: search.inviteId },
        });
      }
      if (search.site) {
        throw redirect({
          to: '/onboarding/project',
          search: { site: search.site, on: search.on },
        });
      }
      throw redirect({ to: '/' });
    }
    // Always fresh: a cached answer outlives an invite that has since expired.
    const registrationAllowed = await context.queryClient.fetchQuery({
      ...context.trpc.auth.registrationAllowed.queryOptions({
        inviteId: search.inviteId,
      }),
      staleTime: 0,
    });
    if (!registrationAllowed) {
      if (oauthSearch) {
        throw redirect({ href: `/login${oauthSearch}`, reloadDocument: true });
      }
      // Keeps the invite: an existing user accepts it by signing in.
      throw redirect({ to: '/login', search: { inviteId: search.inviteId } });
    }
  },
  component: Component,
  validateSearch,
  loader: async ({ context, location }) => {
    await context.queryClient.ensureQueryData(
      context.trpc.auth.providers.queryOptions()
    );
    const search = validateSearch.safeParse(location.search);
    if (search.success && search.data.inviteId) {
      await context.queryClient.prefetchQuery(
        context.trpc.organization.getInvite.queryOptions({
          inviteId: search.data.inviteId,
        })
      );
    }
  },
  pendingComponent: FullPageLoadingState,
});

function Component() {
  const { inviteId, site, on } = Route.useSearch();
  const personalLink = { site, on };
  const { isSelfHosted } = useAppContext();
  const trpc = useTRPC();
  const { data: providers } = useSuspenseQuery(
    trpc.auth.providers.queryOptions()
  );
  const hasOAuthProviders = providers.google || providers.github;
  const oauthSearch = useLocation({ select: signedOAuthSearch });
  const { data: invite } = useQuery(
    trpc.organization.getInvite.queryOptions(
      {
        inviteId,
      },
      {
        enabled: !!inviteId,
      }
    )
  );
  useEffect(() => {
    trackFunnel('auth_page_viewed', {
      page: 'signup',
      hasInvite: Boolean(inviteId),
      inviteExpired: invite?.isExpired ?? null,
      google: providers.google,
      github: providers.github,
      isPersonalLink: Boolean(site),
    });
  }, [inviteId, invite?.isExpired, providers.google, providers.github, site]);

  const signInHref = inviteId
    ? `/login?inviteId=${encodeURIComponent(inviteId)}`
    : `/login${oauthSearch}`;
  const accountDescription = isSelfHosted
    ? 'Set up your account on this Privytics instance.'
    : '10,000 events a month free. No credit card required.';
  const description = oauthSearch
    ? 'Create an account to connect an app to Privytics.'
    : accountDescription;

  return (
    <div className="col w-full gap-8">
      <AuthHeading
        description={description}
        title={site ? `Analytics for ${site}` : 'Create your account'}
      />

      {site && !isSelfHosted && (
        <ul className="col gap-2.5 rounded-xl bg-def-200 p-4 text-sm">
          {PERSONAL_POINTS.map((point) => (
            <li className="row items-start gap-2.5" key={point}>
              <CheckIcon className="mt-0.5 shrink-0 text-highlight" size={16} />
              {point}
            </li>
          ))}
        </ul>
      )}

      {invite && !invite.isExpired && (
        <div className="row items-start gap-3 rounded-xl bg-def-200 p-4">
          <MailOpenIcon className="mt-0.5 shrink-0 text-highlight" size={18} />
          <div className="col gap-0.5">
            <div className="font-medium">
              You are invited to {invite.organization?.name}
            </div>
            <p className="text-muted-foreground text-sm">
              Create your account and you will join the workspace right away.
            </p>
          </div>
        </div>
      )}
      {invite?.isExpired && (
        <div className="row items-start gap-3 rounded-xl bg-destructive/10 p-4">
          <AlertCircleIcon
            className="mt-0.5 shrink-0 text-destructive"
            size={18}
          />
          <div className="col gap-0.5">
            <div className="font-medium">
              The invitation to {invite.organization?.name} has expired
            </div>
            <p className="text-muted-foreground text-sm">
              Ask the workspace owner for a new one. You can still create an
              account now and join later.
            </p>
          </div>
        </div>
      )}

      {hasOAuthProviders && (
        <>
          <div className="col gap-3">
            {providers.google && (
              <SignInOAuth
                inviteId={inviteId}
                personalLink={personalLink}
                provider="google"
                type="sign-up"
              />
            )}
            {providers.github && (
              <SignInOAuth
                inviteId={inviteId}
                personalLink={personalLink}
                provider="github"
                type="sign-up"
              />
            )}
          </div>
          <Or>or sign up with email</Or>
        </>
      )}

      <SignUpEmailForm inviteId={inviteId} personalLink={personalLink} />

      {!isSelfHosted && (
        <p className="text-center text-muted-foreground text-xs leading-relaxed">
          By creating an account you agree to the{' '}
          <a
            className="underline hover:text-foreground"
            href="https://privytics.com/terms"
            rel="noreferrer"
            target="_blank"
          >
            Terms of Service
          </a>{' '}
          and{' '}
          <a
            className="underline hover:text-foreground"
            href="https://privytics.com/privacy"
            rel="noreferrer"
            target="_blank"
          >
            Privacy Policy
          </a>
          .
        </p>
      )}

      <p className="text-center text-muted-foreground text-sm">
        Already have an account?{' '}
        <a className="font-medium text-foreground underline" href={signInHref}>
          Sign in
        </a>
      </p>
    </div>
  );
}
