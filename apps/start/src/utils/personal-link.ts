import { z } from 'zod';

const HOSTNAME = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/;
const HOSTNAME_MAX_LENGTH = 100;
const WWW_PREFIX = /^www\./;
const PLATFORM_KEY = /^[a-z-]{2,20}$/;

/**
 * A link made for one website, `/onboarding?site=acme.com&on=webflow`: it
 * carries what the sign-up would otherwise ask. Anyone can write one, so
 * anything that is not a plain hostname is dropped.
 */
export const zPersonalLink = z.object({
  site: z
    .string()
    .max(HOSTNAME_MAX_LENGTH)
    .toLowerCase()
    .transform((site) => site.replace(WWW_PREFIX, ''))
    .pipe(z.string().regex(HOSTNAME))
    .optional()
    .catch(undefined),
  /** What the site is built with: a site platform or a framework key. */
  on: z.string().regex(PLATFORM_KEY).optional().catch(undefined),
});

export type PersonalLink = z.infer<typeof zPersonalLink>;

/** Where a new account goes next, keeping the website it signed up for. */
export function createProjectPath(
  { site, on }: PersonalLink,
  extra: Record<string, string> = {}
): string {
  const search = new URLSearchParams(extra);
  if (site) {
    search.set('site', site);
    if (on) {
      search.set('on', on);
    }
  }
  const query = search.toString();
  return `/onboarding/project${query && `?${query}`}`;
}
