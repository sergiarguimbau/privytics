import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { describe, expect, test } from 'vitest';
import { AuthError } from './client';
import {
  clientConsentTarget,
  consentTarget,
  isOAuthLinkExpired,
  isPastExpiry,
  oauthContinueUrl,
  signedOAuthSearch,
} from './oauth-query';

// The shape authorize redirects to /login with: repeated `ba_param` and `sig`.
const SIGNED_SEARCH =
  '?client_id=abc&redirect_uri=http%3A%2F%2Flocalhost%3A47777%2Fcallback&scope=privytics+offline_access&exp=1&ba_param=client_id&ba_param=exp&ba_param=redirect_uri&ba_param=scope&sig=x%2By%3D';

function routerAt(href: string) {
  return createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: [href] }),
  });
}

describe('signed OAuth query', () => {
  test('is read byte for byte from the location the router loaded', () => {
    const { location } = routerAt(`/login${SIGNED_SEARCH}`).state;
    expect(signedOAuthSearch(location)).toBe(SIGNED_SEARCH);
    // The reason for reading `publicHref`: TanStack's own copy breaks the signature.
    expect(location.searchStr).not.toBe(SIGNED_SEARCH);
  });

  test('is empty without a signature', () => {
    const { location } = routerAt('/login?inviteId=inv_1').state;
    expect(signedOAuthSearch(location)).toBe('');
  });
});

describe('oauthContinueUrl', () => {
  test('follows the URL better-auth hands back inside an authorize request', () => {
    expect(
      oauthContinueUrl({
        redirect: true,
        url: 'http://localhost:3000/oauth/consent?a=1',
      })
    ).toBe('http://localhost:3000/oauth/consent?a=1');
  });

  test('ignores an ordinary sign-in and a pending second factor', () => {
    expect(
      oauthContinueUrl({ redirect: false, token: 't', url: undefined })
    ).toBe(undefined);
    expect(oauthContinueUrl({ twoFactorRedirect: true })).toBe(undefined);
    expect(oauthContinueUrl(null)).toBe(undefined);
  });
});

test('an invalid signature is an expired link', () => {
  expect(isOAuthLinkExpired(new AuthError('x', 'invalid_signature'))).toBe(
    true
  );
  expect(
    isOAuthLinkExpired(new AuthError('x', 'INVALID_EMAIL_OR_PASSWORD'))
  ).toBe(false);
});

test('a signed query past its `exp` is expired before anyone clicks', () => {
  const now = Date.UTC(2026, 10, 29);
  const expiry = (seconds: number) => `?exp=${seconds}&sig=x`;
  expect(isPastExpiry(expiry(now / 1000 - 1), now)).toBe(true);
  expect(isPastExpiry(expiry(now / 1000 + 600), now)).toBe(false);
});

describe('consentTarget', () => {
  test("names Claude only for Claude's own callback", () => {
    expect(consentTarget('https://claude.ai/some/page')).toEqual({
      kind: 'other',
      host: 'claude.ai',
    });
  });

  test('names claude.ai only over https', () => {
    expect(consentTarget('https://claude.ai/api/mcp/auth_callback')).toEqual({
      kind: 'claude',
      host: 'claude.ai',
    });
    expect(consentTarget('https://claude.com/api/mcp/auth_callback')).toEqual({
      kind: 'claude',
      host: 'claude.com',
    });
    expect(consentTarget('http://claude.ai/cb').kind).toBe('other');
    expect(consentTarget('https://claude.ai.evil.com/cb')).toEqual({
      kind: 'other',
      host: 'claude.ai.evil.com',
    });
  });

  test('names ChatGPT only for its connector callbacks', () => {
    expect(
      consentTarget('https://chatgpt.com/connector_platform_oauth_redirect')
    ).toEqual({ kind: 'chatgpt', host: 'chatgpt.com' });
    expect(consentTarget('https://chatgpt.com/connector/oauth/abc').kind).toBe(
      'chatgpt'
    );
    expect(consentTarget('https://chatgpt.com/elsewhere')).toEqual({
      kind: 'other',
      host: 'chatgpt.com',
    });
  });

  test('treats loopback hosts on any port as this computer', () => {
    expect(consentTarget('http://localhost:61234/callback')).toEqual({
      kind: 'loopback',
      host: 'localhost',
    });
    expect(consentTarget('http://127.0.0.1/callback').kind).toBe('loopback');
    expect(consentTarget('http://[::1]:5000/callback').kind).toBe('loopback');
  });

  test('treats loopback only over http, as RFC 8252 does', () => {
    expect(consentTarget('someapp://localhost/cb')).toEqual({
      kind: 'other',
      host: 'someapp://localhost',
    });
    expect(consentTarget('https://localhost/cb').kind).toBe('other');
  });

  test('shows any other host as it is', () => {
    expect(consentTarget('https://app.example.com/oauth/callback')).toEqual({
      kind: 'other',
      host: 'app.example.com',
    });
    expect(consentTarget(null).kind).toBe('other');
  });
});

describe('clientConsentTarget', () => {
  const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';
  const LOOPBACK = 'http://127.0.0.1:33418/callback';
  const UNTRUSTED = 'https://app.untrusted.test/callback';
  const CHATGPT = 'https://chatgpt.com/connector_platform_oauth_redirect';

  test('a client that can also send codes elsewhere never reads as Claude', () => {
    expect(clientConsentTarget(CLAUDE, [CLAUDE, UNTRUSTED])).toEqual({
      kind: 'other',
      host: 'app.untrusted.test',
    });
    expect(clientConsentTarget(CLAUDE, [CLAUDE, LOOPBACK]).kind).toBe(
      'loopback'
    );
    expect(clientConsentTarget(LOOPBACK, [LOOPBACK, UNTRUSTED]).kind).toBe(
      'other'
    );
    expect(clientConsentTarget(CHATGPT, [CHATGPT, LOOPBACK]).kind).toBe(
      'loopback'
    );
  });

  test("a client with one recipient shows this request's host", () => {
    expect(clientConsentTarget(CLAUDE, [CLAUDE])).toEqual({
      kind: 'claude',
      host: 'claude.ai',
    });
    expect(
      clientConsentTarget('http://localhost:61234/callback', [LOOPBACK])
    ).toEqual({ kind: 'loopback', host: 'localhost' });
    expect(clientConsentTarget(CHATGPT, [CHATGPT])).toEqual({
      kind: 'chatgpt',
      host: 'chatgpt.com',
    });
  });

  test('redirects that could not be read count as untrusted', () => {
    expect(clientConsentTarget(CLAUDE, undefined).kind).toBe('other');
    expect(clientConsentTarget(CLAUDE, []).kind).toBe('other');
  });
});
