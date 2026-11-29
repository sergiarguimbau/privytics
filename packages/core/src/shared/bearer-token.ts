// One reading of `Authorization: Bearer`, shared by MCP and its rate limiter:
// a bucket must name the credential the request is checked against.

const BEARER_SCHEME = 'bearer';
const HEADER_PARTS = 2;

/** RFC 6750: a b64token has no spaces, so anything but `Bearer <token>` carries none. */
export function bearerToken(
  header: string | null | undefined
): string | undefined {
  const parts = (header ?? '').split(' ');
  const [scheme, token] = parts;
  // RFC 7235: the auth scheme is case-insensitive.
  const isBearer =
    parts.length === HEADER_PARTS && scheme?.toLowerCase() === BEARER_SCHEME;
  return isBearer && token ? token : undefined;
}
