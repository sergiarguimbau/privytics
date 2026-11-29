import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { AuthShell } from '@/components/auth/auth-shell';
import { signedOAuthSearch } from '@/integrations/auth/oauth-query';
import { isSignedIn } from '@/utils/route-session';

export const Route = createFileRoute('/_login')({
  beforeLoad: async ({ context, location }) => {
    // Privytics: an authorize request sent here did not see a better-auth
    // session (legacy cookie, `prompt=login`); signing in again continues it.
    if (signedOAuthSearch(location)) {
      return;
    }
    if (await isSignedIn(context)) {
      throw redirect({ to: '/' });
    }
  },
  component: AuthLayout,
});

function AuthLayout() {
  return (
    <AuthShell>
      <Outlet />
    </AuthShell>
  );
}
