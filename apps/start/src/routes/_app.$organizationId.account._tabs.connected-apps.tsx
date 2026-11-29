import { createFileRoute } from '@tanstack/react-router';
import FullPageLoadingState from '@/components/full-page-loading-state';
import ConnectedApps from '@/components/settings/connected-apps';

export const Route = createFileRoute(
  '/_app/$organizationId/account/_tabs/connected-apps'
)({
  component: ConnectedApps,
  pendingComponent: FullPageLoadingState,
});
