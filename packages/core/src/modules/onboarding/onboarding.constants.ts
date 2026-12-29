import { z } from 'zod';
import { zTimezone } from '../organization/organization.constants';

// Allowed next to the site's own origin: the install is first tried on a dev
// server, and a refused event looks like a broken product.
export const LOCAL_DEV_ORIGIN = 'http://localhost:*';
const ANY_ORIGIN = '*';
/** Loopback, private networks and the names reserved for them: never public. */
const LOCAL_HOSTNAME =
  /^(?:localhost|\[::1\]|(?:127|10)(?:\.\d+){3}|192\.168(?:\.\d+){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d+){2}|.+\.(?:localhost|local|test))$/;

/** `http://localhost[:port]` for a page on the person's own computer or network. */
export function asLocalhost(origin: string | undefined): string | undefined {
  // Not URL.parse: this also runs in the dashboard, and older browsers lack it.
  let url: URL;
  try {
    url = new URL(origin ?? '');
  } catch {
    return;
  }
  if (!LOCAL_HOSTNAME.test(url.hostname)) {
    return;
  }
  return `http://localhost${url.port && `:${url.port}`}`;
}

/**
 * What a new project accepts events from. A site that is not online yet has no
 * public address to list, and one published later would be refused in silence.
 */
export function defaultAllowedOrigins(origin: string): string[] {
  return asLocalhost(origin) ? [ANY_ORIGIN] : [origin, LOCAL_DEV_ORIGIN];
}

// Set by openpanel.dev on the first visit, readable by the dashboard because
// both share the registrable domain. The value is URL-encoded JSON matching
// `zOrganizationAttribution`.
export const ATTRIBUTION_COOKIE_NAME = 'op_attribution';
const ATTRIBUTION_FIELD_MAX_LENGTH = 512;
// One bad field (oversized, wrong type) drops that field, not the whole
// first touch.
const zAttributionField = z
  .string()
  .trim()
  .max(ATTRIBUTION_FIELD_MAX_LENGTH)
  .optional()
  .catch(undefined);

export const zOrganizationAttribution = z.object({
  referrer: zAttributionField,
  landingPage: zAttributionField,
  utmSource: zAttributionField,
  utmMedium: zAttributionField,
  utmCampaign: zAttributionField,
  utmContent: zAttributionField,
  utmTerm: zAttributionField,
  firstSeenAt: z.string().datetime().optional().catch(undefined),
});
export type IOrganizationAttribution = z.infer<typeof zOrganizationAttribution>;

// What ends up on the organization row: the cookie plus the referrer resolved
// to the same name/type the event pipeline uses, so Postgres can group by it.
export type IOrganizationAttributionStored = {
  [Key in keyof IOrganizationAttribution]-?: string | null;
} & {
  referrerName: string | null;
  referrerType: string | null;
};

export const zOnboardingProject = z
  .object({
    organization: z.string().optional(),
    organizationId: z.string().optional(),
    // Only used when a new organization is created.
    attribution: zOrganizationAttribution.optional(),
    project: z.string().min(3, 'Use at least 3 characters'),
    domain: z.string().url().or(z.literal('').or(z.null())),
    cors: z.array(z.string()).default([]),
    website: z.boolean(),
    app: z.boolean(),
    backend: z.boolean(),
    timezone: zTimezone.optional(),
  })
  .superRefine((data, ctx) => {
    if (!(data.organization || data.organizationId)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Organization is required',
        path: ['organization'],
      });
      ctx.addIssue({
        code: 'custom',
        message: 'Organization is required',
        path: ['organizationId'],
      });
    }

    if (data.website && !data.domain) {
      ctx.addIssue({
        code: 'custom',
        message: 'Domain is required for website tracking',
        path: ['domain'],
      });
    }

    if (
      data.website === false &&
      data.app === false &&
      data.backend === false
    ) {
      for (const key of ['app', 'backend', 'website']) {
        ctx.addIssue({
          code: 'custom',
          message: 'At least one type must be selected',
          path: [key],
        });
      }
    }
  });
export type IOnboardingProject = z.infer<typeof zOnboardingProject>;
