// Onboarding email cron: the sequential drip driven by the `organization.onboarding`
// pointer. Db, the event-count lookup and email are mocked. `mock.module` is not
// hoisted, so the subject is imported inside `beforeAll`.

import { afterAll, beforeAll, beforeEach, expect, mock, test } from 'bun:test';
import { subDays } from 'date-fns';
import { testCoreConfig } from '../../../test/config-fixture';

const organizationFindMany = mock(async () => [] as unknown[]);
const organizationUpdate = mock(async () => ({}));
const dbMock = {
  organization: { findMany: organizationFindMany, update: organizationUpdate },
};
const deps = {
  db: dbMock,
  config: testCoreConfig(),
} as unknown as import('../../services').ServiceDeps;

const getOrganizationEventsCount = mock(
  async (_deps: unknown, _projectIds: string[]) => 0
);
// Spread a SNAPSHOT of the real module, not a partial factory: `mock.module` replaces
// this specifier process-wide, and every cross-module caller reaches
// `getSettingsForProject` / `getOrganizationByProjectIdCached` through this deep path;
// a partial factory silently deleted them for every later file.
const realOrganizationService = {
  ...(await import('../organization/organization.service')),
};
mock.module('../organization/organization.service', () => ({
  ...realOrganizationService,
  getOrganizationById: mock(async () => null),
  getOrganizationEventsCount,
  connectUserToOrganization: mock(async () => undefined),
}));

afterAll(() => {
  mock.module(
    '../organization/organization.service',
    () => realOrganizationService
  );
});

const sendEmail = mock(
  async (
    _template: string,
    _options: unknown
  ): Promise<Record<string, unknown> | null> => ({})
);
mock.module('../../clients/email', () => ({ sendEmail }));

let runOnboardingCron: typeof import('./onboarding.service').runOnboardingCron;

beforeAll(async () => {
  ({ runOnboardingCron } = await import('./onboarding.service'));
});

const logger = {
  info: mock(() => undefined),
  warn: mock(() => undefined),
  error: mock(() => undefined),
};

function org(overrides: Record<string, unknown> = {}) {
  return {
    id: 'org-1',
    createdAt: new Date(),
    onboarding: null,
    subscriptionStatus: 'free',
    subscriptionEndsAt: new Date('2026-06-16T12:00:00Z'),
    createdByUserId: 'user-1',
    members: [
      {
        user: { id: 'user-1', email: 'user@example.com', firstName: 'Alex' },
      },
    ],
    projects: [{ id: 'proj-1' }],
    ...overrides,
  };
}

beforeEach(() => {
  organizationFindMany.mockClear();
  organizationUpdate.mockClear().mockResolvedValue({});
  getOrganizationEventsCount.mockClear().mockResolvedValue(0);
  sendEmail.mockClear().mockResolvedValue({});
  logger.info.mockClear();
  logger.warn.mockClear();
  logger.error.mockClear();
});

test('returns null and does nothing when self-hosted', async () => {
  const result = await runOnboardingCron(
    { ...deps, config: testCoreConfig({ selfHosted: true }) },
    logger
  );
  expect(result).toBeNull();
  expect(organizationFindMany).not.toHaveBeenCalled();
});

test('sends the welcome email on day 0 with hasData from clickhouse', async () => {
  getOrganizationEventsCount.mockResolvedValue(123);
  organizationFindMany.mockResolvedValue([org()]);

  const result = await runOnboardingCron(deps, logger);

  expect(result).toMatchObject({ emailsSent: 1 });
  expect(sendEmail).toHaveBeenCalledWith('onboarding-welcome', {
    to: 'user@example.com',
    data: expect.objectContaining({ firstName: 'Alex', hasData: true }),
  });
  expect(getOrganizationEventsCount).toHaveBeenCalledWith(deps, ['proj-1']);
  expect(organizationUpdate).toHaveBeenCalledWith({
    where: { id: 'org-1' },
    data: { onboarding: 'onboarding-welcome' },
  });
});

test('does not fetch usage for orgs that are gated on days', async () => {
  organizationFindMany.mockResolvedValue([
    org({
      onboarding: 'onboarding-welcome',
      createdAt: subDays(new Date(), 1), // next email is day 2
    }),
  ]);

  const result = await runOnboardingCron(deps, logger);

  expect(result).toMatchObject({ emailsSent: 0, orgsSkipped: 1 });
  expect(sendEmail).not.toHaveBeenCalled();
  expect(getOrganizationEventsCount).not.toHaveBeenCalled();
});

test('sends the no-data branch of what-to-track on day 2', async () => {
  getOrganizationEventsCount.mockResolvedValue(0);
  organizationFindMany.mockResolvedValue([
    org({
      onboarding: 'onboarding-welcome',
      createdAt: subDays(new Date(), 2),
    }),
  ]);

  await runOnboardingCron(deps, logger);

  expect(sendEmail).toHaveBeenCalledWith('onboarding-what-to-track', {
    to: 'user@example.com',
    data: expect.objectContaining({ hasData: false, eventsCount: 0 }),
  });
});

test('links the install page of the first project, or the workspace without one', async () => {
  const { dashboardUrl } = testCoreConfig();
  organizationFindMany.mockResolvedValue([
    org({ projects: [{ id: 'site' }, { id: 'app' }] }),
    org({ id: 'org-2', projects: [] }),
  ]);

  await runOnboardingCron(deps, logger);

  const links = sendEmail.mock.calls.map(
    ([, options]) =>
      (options as { data: { installUrl: string } }).data.installUrl
  );
  expect(links).toEqual([
    `${dashboardUrl}/org-1/site/settings/tracking`,
    `${dashboardUrl}/org-2`,
  ]);
});

test('completes onboarding once a subscribed org is past the last email', async () => {
  organizationFindMany.mockResolvedValue([
    org({
      onboarding: 'onboarding-feature-request',
      createdAt: subDays(new Date(), 27),
      subscriptionStatus: 'active',
    }),
  ]);

  const result = await runOnboardingCron(deps, logger);

  expect(result).toMatchObject({ emailsSent: 0, orgsCompleted: 1 });
  expect(sendEmail).not.toHaveBeenCalled();
  expect(organizationUpdate).toHaveBeenCalledWith({
    where: { id: 'org-1' },
    data: { onboarding: 'completed' },
  });
});

test('never sends trial emails to a free organization', async () => {
  // Regression: Privytics has no trial, the free plan is permanent. Upstream
  // mailed "your trial is ending" on day 26 to any org that was not 'active',
  // which included every free-tier organization. That email is gone; the
  // sequence now ends at day 14.
  getOrganizationEventsCount.mockResolvedValue(84_211);
  organizationFindMany.mockResolvedValue([
    org({
      onboarding: 'onboarding-feature-request',
      createdAt: subDays(new Date(), 31),
      subscriptionStatus: 'free',
    }),
  ]);

  const result = await runOnboardingCron(deps, logger);

  expect(sendEmail).not.toHaveBeenCalled();
  expect(result).toMatchObject({ emailsSent: 0, orgsCompleted: 1 });
});

test('marks onboarding completed once every email has been sent', async () => {
  organizationFindMany.mockResolvedValue([
    org({
      // The sequence now ends at the day-14 feature-request email; the day-26
      // trial email was removed with the trial itself.
      onboarding: 'onboarding-feature-request',
      createdAt: subDays(new Date(), 31),
    }),
  ]);

  const result = await runOnboardingCron(deps, logger);

  expect(result).toMatchObject({ emailsSent: 0, orgsCompleted: 1 });
  expect(organizationUpdate).toHaveBeenCalledWith({
    where: { id: 'org-1' },
    data: { onboarding: 'completed' },
  });
});

test('completes orgs left on the retired trial-ended pointer', async () => {
  // The day-30 'onboarding-trial-ended' step belongs to the wind-down sequence. Orgs
  // still holding that pointer must finish the drip, not restart it from the welcome
  // email; the runner has to be safe on its own for any that slip through.
  organizationFindMany.mockResolvedValue([
    org({
      onboarding: 'onboarding-trial-ended',
      createdAt: subDays(new Date(), 31),
    }),
  ]);

  const result = await runOnboardingCron(deps, logger);

  expect(result).toMatchObject({ emailsSent: 0, orgsCompleted: 1 });
  expect(sendEmail).not.toHaveBeenCalled();
  expect(organizationUpdate).toHaveBeenCalledWith({
    where: { id: 'org-1' },
    data: { onboarding: 'completed' },
  });
});
