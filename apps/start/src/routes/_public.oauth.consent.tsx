import { useMutation, useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, redirect, useLocation } from '@tanstack/react-router';
import {
  CheckIcon,
  GlobeIcon,
  LaptopIcon,
  SparklesIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { AuthHeading } from '@/components/auth/auth-shell';
import { Button } from '@/components/ui/button';
import { useLogout } from '@/hooks/use-logout';
import { AuthError, unwrap, useAuthClient } from '@/integrations/auth/client';
import {
  type ConsentTarget,
  clientConsentTarget,
  consentTarget,
  isOAuthLinkExpired,
  isPastExpiry,
  OAUTH_ERROR_PATH,
  OAUTH_LINK_EXPIRED,
  oauthContinueUrl,
  signedOAuthSearch,
} from '@/integrations/auth/oauth-query';
import { useTRPC } from '@/integrations/trpc/react';
import { cn } from '@/utils/cn';
import { isSignedIn } from '@/utils/route-session';
import { createTitle } from '@/utils/title';

// Privytics: the consent step of an OAuth authorize request (Claude connecting
// to the MCP). Never framed, never cached.
const CONSENT_HEADERS = {
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'Cache-Control': 'no-store',
};
const CLIENT_NAME_MAX_LENGTH = 60;

export const Route = createFileRoute('/_public/oauth/consent')({
  head: () => ({
    meta: [
      { title: createTitle('Connect an app') },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  headers: () => CONSENT_HEADERS,
  beforeLoad: async ({ context, location }) => {
    const oauthSearch = signedOAuthSearch(location);
    if (!oauthSearch) {
      throw redirect({ to: OAUTH_ERROR_PATH });
    }
    if (isPastExpiry(oauthSearch)) {
      throw redirect({
        to: OAUTH_ERROR_PATH,
        search: { error: OAUTH_LINK_EXPIRED },
      });
    }
    if (!(await isSignedIn(context))) {
      throw redirect({ href: `/login${oauthSearch}`, reloadDocument: true });
    }
  },
  component: ConsentPage,
});

function ConsentPage() {
  const oauthSearch = useLocation({ select: signedOAuthSearch });
  const authClient = useAuthClient();
  const trpc = useTRPC();
  const logout = useLogout(`/login${oauthSearch}`);
  const { data: session } = useSuspenseQuery(trpc.auth.session.queryOptions());
  const query = new URLSearchParams(oauthSearch);
  const redirectUri = query.get('redirect_uri');
  const clientId = query.get('client_id') ?? '';
  const { data: client, isPending: isClientPending } = useQuery({
    queryKey: ['oauth-public-client', clientId],
    queryFn: () =>
      unwrap(
        authClient.$fetch<{ client_name?: string; redirect_uris?: string[] }>(
          '/oauth2/public-client',
          { query: { client_id: clientId } }
        )
      ),
  });
  // Until the client's other redirects are known, Allow waits.
  const target = isClientPending
    ? consentTarget(redirectUri)
    : clientConsentTarget(redirectUri, client?.redirect_uris);
  const consent = useMutation({
    // `oauthProviderClient` adds the signed query from the address bar.
    mutationFn: (accept: boolean) =>
      unwrap(
        authClient.$fetch('/oauth2/consent', {
          method: 'POST',
          body: { accept },
        })
      ),
    onSuccess(data) {
      const url = oauthContinueUrl(data);
      if (url) {
        window.location.href = url;
        return;
      }
      toast.error('Something went wrong');
    },
    onError(error) {
      // Replaced, so the dead query leaves the address bar and history.
      if (isOAuthLinkExpired(error)) {
        window.location.replace(
          `${OAUTH_ERROR_PATH}?error=${OAUTH_LINK_EXPIRED}`
        );
        return;
      }
      // Signed in on the legacy cookie only, which this endpoint does not read.
      if (error instanceof AuthError && error.code === 'UNAUTHORIZED') {
        window.location.href = `/login${oauthSearch}`;
        return;
      }
      toast.error(error.message);
    },
  });
  const busy = consent.isPending || consent.isSuccess;

  return (
    <div className="col w-full gap-8">
      <div className="col gap-5">
        <TargetIcon kind={target.kind} />
        <AuthHeading
          description={
            // Its height is kept while the name loads, so the buttons below
            // do not move under the pointer.
            <span className="block h-5 truncate text-sm">
              {client?.client_name &&
                `Name given by the app: ${truncate(client.client_name)}`}
            </span>
          }
          title={`${targetLabel(target)} wants to connect to your Privytics account`}
        />
      </div>

      {target.kind === 'loopback' && (
        <Notice
          description="Only continue if you just started this from Claude Code or another app on this computer."
          title="An app on this computer is asking"
          variant="warning"
        />
      )}
      {target.kind === 'other' && (
        <Notice
          description={`This request does not come from claude.ai. Only continue if you started it yourself and you trust ${target.host}.`}
          title="Check who is asking"
          variant="danger"
        />
      )}

      <div className="col gap-3">
        <div className="font-medium">It will be able to</div>
        <ul className="col gap-2 text-sm">
          <Capability>
            Read analytics for the projects you have access to
          </Capability>
          <Capability>
            Create projects, and manage dashboards and reports where you have
            write access
          </Capability>
        </ul>
        <p className="text-muted-foreground text-sm">
          You can revoke access at any time in Account → Connected apps.
        </p>
        <p className="text-muted-foreground text-sm">
          What you ask for leaves Privytics for your assistant's provider, under
          your terms with that provider.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Button
          disabled={busy}
          loading={consent.isPending && consent.variables === false}
          onClick={() => consent.mutate(false)}
          size="xl"
          variant="outline"
        >
          Deny
        </Button>
        <Button
          disabled={busy || isClientPending}
          loading={consent.isPending && consent.variables === true}
          onClick={() => consent.mutate(true)}
          size="xl"
        >
          Allow
        </Button>
      </div>

      <p className="text-center text-muted-foreground text-sm">
        Signed in as{' '}
        <span className="font-medium text-foreground">
          {session.user?.email}
        </span>
        .{' '}
        <span className="whitespace-nowrap">
          Not you?{' '}
          <button
            className="font-medium text-foreground underline"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
            type="button"
          >
            Sign out
          </button>
        </span>
      </p>
    </div>
  );
}

function targetLabel(target: ConsentTarget): string {
  if (target.kind === 'loopback') {
    return `An app on your computer (${target.host})`;
  }
  return target.host;
}

function truncate(name: string): string {
  return name.length > CLIENT_NAME_MAX_LENGTH
    ? `${name.slice(0, CLIENT_NAME_MAX_LENGTH - 1)}…`
    : name;
}

// Fixed per kind: a registered `logo_uri` would hand the user's IP and user
// agent to whoever registered the client.
function TargetIcon({ kind }: { kind: ConsentTarget['kind'] }) {
  if (kind === 'claude') {
    return (
      <div className="center-center size-12 rounded-xl bg-[#D97757] text-white">
        <SparklesIcon size={24} />
      </div>
    );
  }
  const Icon = kind === 'loopback' ? LaptopIcon : GlobeIcon;
  return (
    <div className="center-center size-12 rounded-xl bg-def-200 text-muted-foreground">
      <Icon size={24} />
    </div>
  );
}

function Capability({ children }: { children: React.ReactNode }) {
  return (
    <li className="row items-start gap-2">
      <CheckIcon className="mt-0.5 shrink-0 text-highlight" size={16} />
      <span>{children}</span>
    </li>
  );
}

function Notice({
  title,
  description,
  variant,
}: {
  title: string;
  description: string;
  variant: 'warning' | 'danger';
}) {
  const danger = variant === 'danger';
  return (
    <div
      className={cn(
        'row items-start gap-3 rounded-xl p-4',
        danger ? 'bg-destructive/10' : 'bg-orange-400/10'
      )}
    >
      <TriangleAlertIcon
        className={cn(
          'mt-0.5 shrink-0',
          danger ? 'text-destructive' : 'text-orange-500'
        )}
        size={18}
      />
      <div className="col gap-0.5">
        <div className="font-medium">{title}</div>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
    </div>
  );
}
