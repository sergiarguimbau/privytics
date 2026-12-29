import { isOrganizationAdminRole } from '@openpanel/core/modules/organization/organization.constants';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { SearchXIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { BRAND } from '@/brand';
import { EmptyState } from '@/components/empty-state';
import FullPageLoadingState from '@/components/full-page-loading-state';
import { ClientCredentials } from '@/components/onboarding/client-credentials';
import {
  FirstEventStatus,
  useFirstEvents,
} from '@/components/onboarding/first-event-status';
import { InstallGuide } from '@/components/onboarding/install-guide';
import type { SnippetContext } from '@/components/onboarding/install-snippets';
import { InstallTroubleshootingDialog } from '@/components/onboarding/install-troubleshooting';
import { McpConnect } from '@/components/onboarding/mcp-connect';
import { OnboardingHeading } from '@/components/onboarding/onboarding-heading';
import { hasNoAllowance } from '@/components/organization/plan-state';
import { LinkButton } from '@/components/ui/button';
import { useAppContext } from '@/hooks/use-app-context';
import {
  isRealClientSecret,
  useClientSecret,
  useMcpToken,
} from '@/hooks/use-client-secret';
import { useTRPC } from '@/integrations/trpc/react';
import { cn } from '@/utils/cn';
import { trackFunnel, useSecondsOnStep } from '@/utils/funnel-tracking';
import { zPersonalLink } from '@/utils/personal-link';
import { isSignedIn } from '@/utils/route-session';
import { createEntityTitle, PAGE_TITLES } from '@/utils/title';

export const Route = createFileRoute('/_steps/onboarding/$projectId/connect')({
  head: () => ({
    meta: [{ title: createEntityTitle('Install', PAGE_TITLES.ONBOARDING) }],
  }),
  beforeLoad: async ({ context }) => {
    if (!(await isSignedIn(context))) {
      throw redirect({ to: '/onboarding' });
    }
  },
  component: Component,
  validateSearch: zPersonalLink,
  loader: async ({ context, params }) => {
    const projectQuery =
      context.trpc.project.getProjectWithClients.queryOptions({
        projectId: params.projectId,
      });
    await context.queryClient.prefetchQuery(projectQuery);
    const project = context.queryClient.getQueryData(projectQuery.queryKey);
    if (!project) {
      return;
    }
    // An org without free events rejects every event, so the install could
    // never verify. Billing first, as when the org was created. Fresh, not
    // cached: a plan bought a moment ago must not bounce back to billing.
    const organizationId = project.organizationId;
    // A failed lookup must not block the install step, as the prefetch never did.
    const organization = await context.queryClient
      .fetchQuery({
        ...context.trpc.organization.get.queryOptions({ organizationId }),
        staleTime: 0,
      })
      .catch(() => null);
    if (organization && hasNoAllowance(organization)) {
      // Only admins can open billing; a member goes back to the project,
      // where the activation banner says to ask an admin.
      const access = await context.queryClient.fetchQuery(
        context.trpc.organization.myAccess.queryOptions({ organizationId })
      );
      if (!(access && isOrganizationAdminRole(access.role))) {
        throw redirect({
          to: '/$organizationId/$projectId',
          params: { organizationId, projectId: params.projectId },
        });
      }
      throw redirect({
        to: '/$organizationId/billing',
        params: { organizationId },
      });
    }
  },
  pendingComponent: FullPageLoadingState,
});

function Component() {
  const { projectId } = Route.useParams();
  const { site, on } = Route.useSearch();
  const trpc = useTRPC();
  const { apiUrl, scriptUrl } = useAppContext();
  const { data: project } = useQuery(
    trpc.project.getProjectWithClients.queryOptions({ projectId })
  );
  const client = project?.clients.find(
    (candidate) => candidate.type === 'write'
  );
  const [secret, secretReady] = useClientSecret(projectId);
  const [mcpToken, mcpTokenReady] = useMcpToken(projectId);
  const keysReady = secretReady && mcpTokenReady;
  const secondsOnStep = useSecondsOnStep();
  const { events, isVerified } = useFirstEvents(projectId, secondsOnStep);
  const hasSecret = isRealClientSecret(secret);

  // Once per visit, after session storage has been read so the key flags
  // are real; the keys do not change while the page is open.
  const viewedProjectId = useRef<string | null>(null);
  useEffect(() => {
    if (!keysReady || viewedProjectId.current === projectId) {
      return;
    }
    viewedProjectId.current = projectId;
    trackFunnel('onboarding_connect_viewed', {
      projectId,
      types: project?.types ?? [],
      hasSecret,
      hasMcpToken: Boolean(mcpToken),
    });
  }, [keysReady, projectId, project?.types, hasSecret, mcpToken]);

  const openDashboard = (from: 'status' | 'footer') =>
    trackFunnel('onboarding_dashboard_opened', {
      projectId,
      verified: isVerified,
      from,
      secondsOnStep: secondsOnStep(),
    });

  if (!(project && client)) {
    return (
      <EmptyState
        description="This project doesn't exist or isn't ready yet. Reload the page to try again."
        icon={SearchXIcon}
        title="Project not found"
        variant="page"
      />
    );
  }

  // Secrets only exist in the browser session right after creation (the
  // server stores hashes). Snippets fall back to a placeholder without them.
  const context: SnippetContext = {
    clientId: client.id,
    clientSecret: hasSecret ? secret : null,
    // Privytics: always set, the published SDKs default to OpenPanel's host.
    apiUrl,
    scriptUrl,
  };
  const dashboard = {
    to: '/$organizationId/$projectId',
    params: { organizationId: project.organizationId, projectId: project.id },
  } as const;

  // One DOM copy of the sidebar: under the heading on small screens, the
  // right column on large ones. The second grid row is 1fr so the sidebar's
  // extra height lands below the left stack instead of between its blocks.
  const sidebarPlacement =
    'col gap-5 lg:col-start-2 lg:row-span-2 lg:row-start-1';

  return (
    <div className="flex flex-col gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-12">
      <OnboardingHeading
        className="lg:col-start-1"
        description={
          <>
            Add the snippet to{' '}
            <strong className="text-foreground">{project.name}</strong> and we
            confirm the first event right here.{' '}
            {site
              ? 'Keep the analytics you have: both run side by side, so you can compare them for as long as you like.'
              : 'Your keys stay on the side; you can also do this later from the dashboard.'}
          </>
        }
        title={`Install ${BRAND.name}`}
      />
      {/* Whoever comes from a personal link reads it on a phone: steps first. */}
      <aside className={cn(sidebarPlacement, site && 'max-lg:order-last')}>
        <FirstEventStatus
          events={events}
          help={
            <InstallTroubleshootingDialog context={context} project={project} />
          }
        >
          {isVerified && (
            <LinkButton
              className="w-full"
              onClick={() => openDashboard('status')}
              size="lg"
              {...dashboard}
            >
              Open dashboard
            </LinkButton>
          )}
        </FirstEventStatus>
        <ClientCredentials
          clientId={client.id}
          clientSecret={context.clientSecret}
          mcpToken={mcpToken}
          projectId={project.id}
        />
        <McpConnect
          apiUrl={apiUrl}
          mcpToken={mcpToken}
          organizationId={project.organizationId}
          projectId={project.id}
        />
      </aside>
      <div className="col gap-10 lg:col-start-1">
        <InstallGuide
          context={context}
          defaultMethod={site ? 'manual' : 'ai'}
          on={on}
          projectId={project.id}
          projectName={project.name}
          projectTypes={project.types}
          site={site}
        />
        <div className="row items-center justify-between gap-4 border-t pt-8">
          {isVerified ? (
            <span className="text-muted-foreground">You are all set.</span>
          ) : (
            <Link
              className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              onClick={() =>
                trackFunnel('onboarding_skipped', {
                  projectId,
                  secondsOnStep: secondsOnStep(),
                })
              }
              {...dashboard}
            >
              Skip for now, I will install later
            </Link>
          )}
          <LinkButton
            onClick={() => openDashboard('footer')}
            size="xl"
            variant={isVerified ? 'default' : 'outline'}
            {...dashboard}
          >
            Open dashboard
          </LinkButton>
        </div>
      </div>
    </div>
  );
}
