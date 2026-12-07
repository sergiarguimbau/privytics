// Our own analytics: sign-ups made to connect an assistant, which never reach
// onboarding, and the answer given on its authorization page. Counted on the
// account's own profile by the API, once the provider has done its part, so a
// reload, an expired link or a second browser counts nothing.

import type { OpenPanel } from '@openpanel/sdk';
import type { Db } from '../../../context';
import { assistantSource } from '../auth.constants';

const CLIENT_NAME_MAX_LENGTH = 60;
const EMAIL_PROVIDER = 'email';

type SelfTracking = Pick<OpenPanel, 'track'>;

async function assistantProperties(db: Db, clientId: string | null) {
  const client = clientId
    ? await db.oauthClient.findUnique({
        where: { clientId },
        select: { name: true, redirectUris: true },
      })
    : null;
  return {
    assistant: assistantSource(client?.redirectUris ?? []),
    client: client?.name?.slice(0, CLIENT_NAME_MAX_LENGTH),
  };
}

/** The OAuth client an authorize query names. */
export function clientIdOf(authorizeQuery: string): string | null {
  return new URLSearchParams(authorizeQuery).get('client_id');
}

/**
 * The social provider a `/callback/:id` request signs in with, else email:
 * accounts are only created by email sign-up and social callbacks.
 */
export function signUpProvider(path: string | undefined): string {
  const match = path?.match(/^\/callback\/([^/]+)$/);
  return match?.[1] ?? EMAIL_PROVIDER;
}

export async function trackAssistantSignUp(
  db: Db,
  op: SelfTracking,
  signUp: { userId: string; provider: string; clientId: string | null }
): Promise<void> {
  await op.track('auth_signup_succeeded', {
    profileId: signUp.userId,
    provider: signUp.provider,
    via: 'assistant',
    ...(await assistantProperties(db, signUp.clientId)),
  });
}

export async function trackConsentAnswer(
  db: Db,
  op: SelfTracking,
  answer: { userId: string; accepted: boolean; clientId: string | null }
): Promise<void> {
  await op.track(
    answer.accepted ? 'oauth_consent_approved' : 'oauth_consent_denied',
    {
      profileId: answer.userId,
      ...(await assistantProperties(db, answer.clientId)),
    }
  );
}
