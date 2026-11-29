import { createFileRoute, Outlet, useLocation } from '@tanstack/react-router';
import { AuthShell } from '@/components/auth/auth-shell';

// Privytics: nothing competes with the consent decision or an OAuth error.
const OAUTH_PATH_PREFIX = '/oauth/';

export const Route = createFileRoute('/_public')({
  component: PublicLayout,
});

function PublicLayout() {
  const isOAuthStep = useLocation({
    select: (location) => location.pathname.startsWith(OAUTH_PATH_PREFIX),
  });
  return (
    <AuthShell showcase={!isOAuthStep}>
      <Outlet />
    </AuthShell>
  );
}
