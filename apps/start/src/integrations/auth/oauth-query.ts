import { oauthRedirectKind } from '@openpanel/core/modules/auth/auth.constants';
import { AuthError } from './client';

// Privytics: an OAuth authorize request (Claude connecting to the MCP) reaches
// /login, /onboarding, /verify and /oauth/consent with a signed query (`sig`),
// which `oauthProviderClient` sends back with every sign-in POST. It has to
// stay byte for byte: TanStack re-serializes the repeated `ba_param` keys as
// one JSON value and the signature no longer matches. So these pages read the
// query the document was loaded with, and carry it only through full document
// navigations, never through `search`.

const SIGNATURE_PARAM = 'sig';
/** Unix seconds; the signature stops being accepted after it. */
const EXPIRY_PARAM = 'exp';
const INVALID_SIGNATURE = 'invalid_signature';
const MS_PER_SECOND = 1000;

/** Where the API sends a rejected authorize request, and where we send a dead one. */
export const OAUTH_ERROR_PATH = '/oauth/error';

/** `?error=` on /login once the signed query is past its 10 minutes. */
export const OAUTH_LINK_EXPIRED = 'oauth_link_expired';
export const OAUTH_LINK_EXPIRED_MESSAGE =
  'This sign-in link has expired. Start the connection again from your app.';

/**
 * The signed query the page was loaded with, or '' without one.
 * `publicHref` keeps the original bytes; `searchStr` is TanStack's copy.
 */
export function signedOAuthSearch(location: { publicHref: string }): string {
  const { search } = new URL(location.publicHref, 'http://localhost');
  return new URLSearchParams(search).has(SIGNATURE_PARAM) ? search : '';
}

/**
 * Inside an authorize request, better-auth answers a sign-in, sign-up,
 * second factor or consent with the URL the request continues at.
 */
export function oauthContinueUrl(data: unknown): string | undefined {
  if (
    typeof data === 'object' &&
    data !== null &&
    'redirect' in data &&
    data.redirect === true &&
    'url' in data &&
    typeof data.url === 'string'
  ) {
    return data.url;
  }
  return undefined;
}

/** Tells an expired link apart before anyone clicks; a forged one fails on submit. */
export function isPastExpiry(oauthSearch: string, now = Date.now()): boolean {
  const expiry = Number(new URLSearchParams(oauthSearch).get(EXPIRY_PARAM));
  return expiry * MS_PER_SECOND < now;
}

export function isOAuthLinkExpired(error: unknown): boolean {
  return error instanceof AuthError && error.code === INVALID_SIGNATURE;
}

/** Drops the expired query and says why; signing in then opens the dashboard. */
export function leaveIfOAuthLinkExpired(error: unknown): boolean {
  if (!isOAuthLinkExpired(error)) {
    return false;
  }
  window.location.replace(`/login?error=${OAUTH_LINK_EXPIRED}`);
  return true;
}

export interface ConsentTarget {
  kind: ReturnType<typeof oauthRedirectKind>;
  host: string;
}

/** Who asks, as far as we can tell: the host the code would be sent to. */
export function consentTarget(redirectUri: string | null): ConsentTarget {
  if (!redirectUri) {
    return { kind: 'other', host: 'Unknown app' };
  }
  let url: URL;
  try {
    url = new URL(redirectUri);
  } catch {
    return { kind: 'other', host: redirectUri };
  }
  const kind = oauthRedirectKind(url);
  if (kind !== 'other') {
    return { kind, host: url.hostname };
  }
  // `myapp://localhost` must not read as this computer, nor as a website.
  const isWeb = url.protocol === 'https:' || url.protocol === 'http:';
  return { kind, host: isWeb ? url.host : `${url.protocol}//${url.host}` };
}

const LEAST_TRUSTED_FIRST: ConsentTarget['kind'][] = [
  'other',
  'loopback',
  'chatgpt',
  'claude',
];

/**
 * Consent covers the client, not this redirect: approving lets it send codes
 * to every URI it registered without asking again. So the page shows the
 * least trusted of them, and 'other' when they could not be read.
 */
export function clientConsentTarget(
  redirectUri: string | null,
  registeredRedirectUris: readonly string[] | undefined
): ConsentTarget {
  const requested = consentTarget(redirectUri);
  if (!registeredRedirectUris?.length) {
    return { ...requested, kind: 'other' };
  }
  const trust = (target: ConsentTarget) =>
    LEAST_TRUSTED_FIRST.indexOf(target.kind);
  return registeredRedirectUris
    .map(consentTarget)
    .reduce(
      (least, target) => (trust(target) < trust(least) ? target : least),
      requested
    );
}
