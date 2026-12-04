// The ceilings exist so an input cannot choose how much work the server does:
// a password reaches argon2. These assert the bound fires
// and, just as importantly, that an ordinary value still passes.

import { describe, expect, test } from 'bun:test';
import { MAX_PASSWORD, MAX_TOKEN } from '../../shared/limits.constants';
import {
  oauthRedirectKind,
  zPassword,
  zRequestResetPassword,
  zResetPassword,
  zSignInEmail,
  zSignInShare,
  zSignUpEmail,
  zTotpCode,
} from './auth.constants';

const long = (n: number) => 'a'.repeat(n);

describe('passwords are bounded before argon2 sees them', () => {
  test('an ordinary password passes', () => {
    expect(zPassword.safeParse('correct horse battery').success).toBe(true);
  });

  test('exactly the maximum passes, one over does not', () => {
    expect(zPassword.safeParse(long(MAX_PASSWORD)).success).toBe(true);
    expect(zPassword.safeParse(long(MAX_PASSWORD + 1)).success).toBe(false);
  });

  test('the minimum still applies', () => {
    expect(zPassword.safeParse('short').success).toBe(false);
  });

  test('sign-in, sign-up, reset and share all carry the bound', () => {
    const huge = long(200_000);
    expect(
      zSignInEmail.safeParse({ email: 'a@b.co', password: huge }).success
    ).toBe(false);
    expect(
      zSignUpEmail.safeParse({
        firstName: 'A',
        lastName: 'B',
        email: 'a@b.co',
        password: huge,
      }).success
    ).toBe(false);
    expect(
      zResetPassword.safeParse({ token: 't', password: huge }).success
    ).toBe(false);
    expect(
      zSignInShare.safeParse({ password: huge, shareId: 's' }).success
    ).toBe(false);
  });
});

describe('the TOTP inputs are bounded', () => {
  test('a six-digit code still passes, with spaces stripped', () => {
    expect(zTotpCode.parse('123 456')).toBe('123456');
  });

  test('a huge TOTP code is refused before the regex runs over it', () => {
    expect(zTotpCode.safeParse(long(MAX_TOKEN + 1)).success).toBe(false);
  });
});

describe('emails and names', () => {
  test('a normal address passes and an over-long one does not', () => {
    expect(
      zRequestResetPassword.safeParse({ email: 'someone@example.com' }).success
    ).toBe(true);
    expect(
      zRequestResetPassword.safeParse({ email: `${long(300)}@example.com` })
        .success
    ).toBe(false);
  });

  test('a whitespace-only name is refused, and a real one is trimmed', () => {
    const base = {
      email: 'a@b.co',
      password: 'longenough',
    };
    expect(
      zSignUpEmail.safeParse({ ...base, firstName: '   ', lastName: 'B' })
        .success
    ).toBe(false);
    const ok = zSignUpEmail.safeParse({
      ...base,
      firstName: '  Ada  ',
      lastName: 'Lovelace',
    });
    expect(ok.success).toBe(true);
    expect(ok.success && ok.data.firstName).toBe('Ada');
  });
});

describe('who an authorization code goes to', () => {
  const kind = (uri: string) => oauthRedirectKind(new URL(uri));

  test("only Claude's own callback is Claude", () => {
    expect(kind('https://claude.ai/api/mcp/auth_callback')).toBe('claude');
    expect(kind('https://claude.com/api/mcp/auth_callback')).toBe('claude');
    expect(kind('https://claude.ai/api/mcp/auth_callback?state=s')).toBe(
      'claude'
    );
  });

  test('anything else on a Claude host is not', () => {
    for (const uri of [
      'https://claude.ai/',
      'https://claude.ai/api/mcp/auth_callback/',
      'https://claude.ai/api/mcp/other',
      'https://claude.ai:8443/api/mcp/auth_callback',
      'http://claude.ai/api/mcp/auth_callback',
      'https://claude.ai.evil.test/api/mcp/auth_callback',
    ]) {
      expect({ uri, kind: kind(uri) }).toEqual({ uri, kind: 'other' });
    }
  });

  test("only ChatGPT's connector callbacks are ChatGPT", () => {
    expect(kind('https://chatgpt.com/connector_platform_oauth_redirect')).toBe(
      'chatgpt'
    );
    expect(kind('https://chatgpt.com/connector/oauth/abc123')).toBe('chatgpt');
    for (const uri of [
      'https://chatgpt.com/',
      'https://chatgpt.com/connector_platform_oauth_redirect/',
      'https://chatgpt.com/connector/other',
      'https://chatgpt.com/connector/oauth/',
      'https://chatgpt.com/connector/oauth/a/b',
      'https://chatgpt.com/connector/oauth/x%2F..%2Fother',
      'https://chatgpt.com:8443/connector_platform_oauth_redirect',
      'http://chatgpt.com/connector_platform_oauth_redirect',
      'https://chat.openai.com/connector_platform_oauth_redirect',
      'https://chatgpt.com.evil.test/connector/oauth/abc123',
    ]) {
      expect({ uri, kind: kind(uri) }).toEqual({ uri, kind: 'other' });
    }
  });

  test('every loopback host and port over http is this machine', () => {
    expect(kind('http://localhost:61234/callback')).toBe('loopback');
    expect(kind('http://127.0.0.1/callback')).toBe('loopback');
    expect(kind('http://[::1]:5000/callback')).toBe('loopback');
    expect(kind('https://localhost/callback')).toBe('other');
  });
});
