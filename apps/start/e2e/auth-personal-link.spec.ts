// A link written for one website, as sent by email: the site is filled in from
// the sign-up to the install guide.

import { FRESH_CONTEXT, gotoHydrated } from './auth-helpers';
import { expect, test } from './fixtures';

test.use({ storageState: FRESH_CONTEXT });
test.describe.configure({ timeout: 120_000 });

test('a personal link signs up and creates the project in one click', async ({
  page,
}) => {
  const site = `shop-${Date.now()}.com`;
  await gotoHydrated(page, `/onboarding?site=www.${site}&on=webflow`);
  await expect(
    page.getByRole('heading', { name: `Analytics for ${site}` })
  ).toBeVisible();

  await page.getByLabel('First name').fill('Ada');
  await page.getByLabel('Last name').fill('Lovelace');
  await page.getByLabel('Email').fill(`ada+${Date.now()}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('a-long-password-1');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(
    page.getByRole('heading', { name: `Set up ${site}` })
  ).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Create project' }).click();

  await page.waitForURL(/\/connect/, { timeout: 30_000 });
  await expect(page.getByText('Head Code. Paste it')).toBeVisible();
  await page.getByRole('tab', { name: 'Get help' }).click();
  const askUs = page.getByRole('link', { name: 'Ask us to install it' });
  await expect(askUs).toHaveAttribute('href', new RegExp(site));

  // Opened again, it goes to the project step instead of a second sign-up.
  await page.goto(`/onboarding?site=${site}`);
  await page.waitForURL(/\/onboarding\/project/);
  await expect(page.getByLabel('Project name')).toHaveValue(site);
});

test('a link with something that is not a website is the normal sign-up', async ({
  page,
}) => {
  await gotoHydrated(page, '/onboarding?site=you%20won%20a%20prize');
  await expect(
    page.getByRole('heading', { name: 'Create your account' })
  ).toBeVisible();
});
