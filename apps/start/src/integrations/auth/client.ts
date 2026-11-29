import { oauthProviderClient } from '@better-auth/oauth-provider/client';
import {
  inferAdditionalFields,
  twoFactorClient,
} from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import { useMemo } from 'react';
import { useAppContext } from '@/hooks/use-app-context';

const AUTH_PATH = '/api/auth';

function createDashboardAuthClient(apiUrl: string) {
  return createAuthClient({
    baseURL: `${apiUrl}${AUTH_PATH}`,
    fetchOptions: { credentials: 'include' },
    plugins: [
      // Privytics: on a page opened by an OAuth authorize request (`sig` in the
      // URL), sends that signed query along so the request continues after login.
      oauthProviderClient(),
      twoFactorClient(),
      inferAdditionalFields({
        user: {
          firstName: { type: 'string', required: false },
          lastName: { type: 'string', required: false },
        },
      }),
    ],
  });
}

export type AuthClient = ReturnType<typeof createDashboardAuthClient>;

export function useAuthClient(): AuthClient {
  const { apiUrl } = useAppContext();
  return useMemo(() => createDashboardAuthClient(apiUrl), [apiUrl]);
}

interface AuthResult<T> {
  data: T | null;
  // `error` is how the OAuth provider names its codes (`invalid_signature`).
  error: { message?: string; code?: string; error?: string } | null;
}

export class AuthError extends Error {
  readonly code: string | undefined;

  constructor(message: string, code: string | undefined) {
    super(message);
    this.code = code;
  }
}

/** better-auth answers `{ data, error }`; react-query wants a throw. */
export async function unwrap<T>(request: Promise<AuthResult<T>>): Promise<T> {
  const { data, error } = await request;
  if (error) {
    const code = error.code ?? error.error;
    throw new AuthError(error.message || code || 'Something went wrong', code);
  }
  if (data === null) {
    throw new Error('Something went wrong');
  }
  return data;
}
