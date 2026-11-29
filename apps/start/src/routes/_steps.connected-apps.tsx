import { createFileRoute, redirect } from '@tanstack/react-router';
import FullPageLoadingState from '@/components/full-page-loading-state';
import ConnectedApps from '@/components/settings/connected-apps';
import { isSignedIn } from '@/utils/route-session';
import { createTitle } from '@/utils/title';

// Privytics: the account tab needs an organization, and someone who signed up
// inside Claude's connect flow may not have one yet.
export const Route = createFileRoute('/_steps/connected-apps')({
  head: () => ({ meta: [{ title: createTitle('Connected apps') }] }),
  beforeLoad: async ({ context }) => {
    if (!(await isSignedIn(context))) {
      throw redirect({ to: '/login' });
    }
  },
  component: ConnectedApps,
  pendingComponent: FullPageLoadingState,
});
