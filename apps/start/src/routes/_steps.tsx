import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Outlet } from '@tanstack/react-router';
import { LogOutIcon, PlugIcon } from 'lucide-react';
import { BRAND } from '@/brand';
import { LogoSquare } from '@/components/logo';
import {
  STEP_NAMES,
  useOnboardingShellConfig,
} from '@/components/onboarding/onboarding-shell';
import { Button, LinkButton } from '@/components/ui/button';
import { useLogout } from '@/hooks/use-logout';
import { useTRPC } from '@/integrations/trpc/react';
import { cn } from '@/utils/cn';
import { trackFunnel } from '@/utils/funnel-tracking';
import { createEntityTitle, PAGE_TITLES } from '@/utils/title';

export const Route = createFileRoute('/_steps')({
  component: OnboardingLayout,
  head: () => ({
    meta: [{ title: createEntityTitle('Project', PAGE_TITLES.ONBOARDING) }],
  }),
});

function OnboardingLayout() {
  const logout = useLogout();
  const trpc = useTRPC();
  const { step, wide } = useOnboardingShellConfig();
  // Privytics: without an organization there is no account page to find them on.
  const { data: connectedApps = [] } = useQuery(
    trpc.connectedApps.list.queryOptions()
  );
  const width = wide ? 'max-w-5xl' : 'max-w-2xl';
  return (
    <div className="min-h-screen bg-background">
      <header
        className={cn(
          'mx-auto flex w-full items-center justify-between px-6 py-6',
          width
        )}
      >
        <a className="row items-center gap-2.5 font-medium" href="/">
          <LogoSquare className="size-8 shrink-0" />
          <span>{BRAND.name}</span>
        </a>
        <div className="row items-center gap-1">
          {step && connectedApps.length > 0 && (
            <LinkButton
              aria-label="Connected apps"
              icon={PlugIcon}
              responsive
              size="sm"
              to="/connected-apps"
              variant="ghost"
            >
              Connected apps
            </LinkButton>
          )}
          <Button
            icon={LogOutIcon}
            loading={logout.isPending}
            onClick={() => {
              if (step) {
                trackFunnel('onboarding_signed_out', {
                  step: STEP_NAMES[step - 1] ?? String(step),
                });
              }
              logout.mutate();
            }}
            size="sm"
            variant="ghost"
          >
            Sign out
          </Button>
        </div>
      </header>
      <main className={cn('mx-auto w-full px-6 pt-8 pb-24', width)}>
        {step && <StepIndicator current={step} />}
        <Outlet />
      </main>
    </div>
  );
}

function StepIndicator({ current }: { current: number }) {
  const currentIndex = current - 1;
  return (
    <nav aria-label="Onboarding progress" className="col mb-8 gap-3">
      <div className="text-muted-foreground text-sm tabular-nums">
        Step {current} of {STEP_NAMES.length}
      </div>
      <ol className="row gap-2">
        {STEP_NAMES.map((name, index) => (
          <li
            aria-current={index === currentIndex ? 'step' : undefined}
            className={cn(
              'h-1 flex-1 rounded-full transition-colors',
              index <= currentIndex ? 'bg-foreground' : 'bg-def-300'
            )}
            key={name}
          >
            <span className="sr-only">{name}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}
