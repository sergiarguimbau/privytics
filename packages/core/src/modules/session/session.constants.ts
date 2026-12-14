/**
 * Google Analytics 4's "engaged session", with its default of 10 seconds. An
 * event on its own does not count as engagement: apps also send events nobody
 * triggered, such as one when the page is left.
 */
export const ENGAGED_SESSION_MIN_SCREEN_VIEWS = 2;
export const ENGAGED_SESSION_MIN_DURATION_MS = 10_000;

export function isBouncedSession(session: {
  screenViewCount: number;
  durationMs: number;
  revenue: number;
}): boolean {
  return (
    session.screenViewCount < ENGAGED_SESSION_MIN_SCREEN_VIEWS &&
    session.durationMs < ENGAGED_SESSION_MIN_DURATION_MS &&
    session.revenue <= 0
  );
}

/** Shown with the bounce rate in the dashboard and given to AI assistants. */
export const BOUNCE_DEFINITION = `A bounce is a session with fewer than ${ENGAGED_SESSION_MIN_SCREEN_VIEWS} page views, less than ${ENGAGED_SESSION_MIN_DURATION_MS / 1000} seconds between its first and last event, and no revenue.`;
