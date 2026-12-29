import { describe, expect, it } from 'vitest';
import { createProjectPath, zPersonalLink } from './personal-link';

describe('zPersonalLink', () => {
  it.each([
    ['acme.com', 'acme.com'],
    ['www.Acme.com', 'acme.com'],
    ['shop.acme.co.uk', 'shop.acme.co.uk'],
    ['37signals.com', '37signals.com'],
    ['acme.com/<script>', undefined],
    ['https://acme.com', undefined],
    ['acme', undefined],
    ['you won a prize.com', undefined],
    [`${'a'.repeat(120)}.com`, undefined],
    [42, undefined],
  ])('reads site %s as %s', (site, expected) => {
    expect(zPersonalLink.parse({ site }).site).toBe(expected);
  });

  it('drops an unusable platform and keeps the site', () => {
    expect(zPersonalLink.parse({ site: 'acme.com', on: 'a b"' })).toEqual({
      site: 'acme.com',
      on: undefined,
    });
  });
});

describe('createProjectPath', () => {
  it('keeps the website through the sign-up', () => {
    expect(
      createProjectPath({ site: 'acme.com', on: 'gtm' }, { signup: 'google' })
    ).toBe('/onboarding/project?signup=google&site=acme.com&on=gtm');
  });

  it('is the plain page without one', () => {
    expect(createProjectPath({})).toBe('/onboarding/project');
    expect(createProjectPath({ on: 'gtm' })).toBe('/onboarding/project');
  });
});
