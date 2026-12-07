import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { Db } from '../../../context';
import {
  clientIdOf,
  signUpProvider,
  trackAssistantSignUp,
  trackConsentAnswer,
} from './oauth-tracking';

const track = mock(
  async (_name: string, _properties?: Record<string, unknown>) => undefined
);
const op = { track };
const db = {
  oauthClient: {
    findUnique: async () => ({
      name: 'Claude',
      redirectUris: ['https://claude.ai/api/mcp/auth_callback'],
    }),
  },
} as unknown as Db;

describe('signUpProvider', () => {
  it('names the social provider of a callback', () => {
    expect(signUpProvider('/callback/google')).toBe('google');
    expect(signUpProvider('/callback/github')).toBe('github');
  });

  it('calls everything else an email sign-up', () => {
    expect(signUpProvider('/sign-up/email')).toBe('email');
    expect(signUpProvider(undefined)).toBe('email');
  });
});

describe('clientIdOf', () => {
  it('reads the client from an authorize query', () => {
    expect(clientIdOf('client_id=abc&ba_iat=1&sig=x')).toBe('abc');
    expect(clientIdOf('sig=x')).toBe(null);
  });
});

describe('events', () => {
  beforeEach(() => {
    track.mockClear();
  });

  it('counts an assistant sign-up on the account', async () => {
    await trackAssistantSignUp(db, op, {
      userId: 'user-1',
      provider: 'google',
      clientId: 'abc',
    });
    expect(track.mock.calls).toEqual([
      [
        'auth_signup_succeeded',
        {
          profileId: 'user-1',
          provider: 'google',
          via: 'assistant',
          assistant: 'claude',
          client: 'Claude',
        },
      ],
    ]);
  });

  it('counts the answer on the account', async () => {
    await trackConsentAnswer(db, op, {
      userId: 'user-1',
      accepted: false,
      clientId: 'abc',
    });
    expect(track.mock.calls).toEqual([
      [
        'oauth_consent_denied',
        { profileId: 'user-1', assistant: 'claude', client: 'Claude' },
      ],
    ]);
  });
});
