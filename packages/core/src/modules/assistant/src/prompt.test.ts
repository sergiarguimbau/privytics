import { describe, expect, test } from 'bun:test';
import { buildSystemPrompt } from './prompt';

const base = {
  projectName: 'Acme',
  timezone: 'UTC',
  now: new Date('2026-10-19T12:00:00Z'),
  searchConsole: false,
};

describe('buildSystemPrompt', () => {
  test('Cloud users are never sent to environment variables', () => {
    const prompt = buildSystemPrompt({ ...base, selfHosted: false });
    expect(prompt).toContain('This is Privytics');
    expect(prompt).toContain('never suggest');
    expect(prompt).toContain('mailto:support@privytics.com');
    expect(prompt).toContain('https://api.privytics.com/mcp');
    expect(prompt).toContain('apiUrl https://api.privytics.com');
    expect(prompt).toContain('scriptUrl https://privytics.com/op1.js');
    expect(prompt).toContain('You are the Privytics assistant');
    expect(prompt).not.toContain('hello@openpanel.dev');
    expect(prompt).not.toContain('api.openpanel.dev');
    expect(prompt).not.toContain('self-hosted Privytics install');
  });

  test('self-hosters are told they own the stack', () => {
    const prompt = buildSystemPrompt({ ...base, selfHosted: true });
    expect(prompt).toContain('self-hosted Privytics install');
    expect(prompt).toContain('There is no billing');
    expect(prompt).not.toContain('hello@openpanel.dev');
    expect(prompt).not.toContain('https://privytics.com/op1.js');
  });

  test('Search Console pages are offered only where it can be connected', () => {
    const without = buildSystemPrompt({ ...base, selfHosted: false });
    expect(without).not.toContain('- seo:');
    expect(without).not.toContain('- settingsGsc:');
    expect(without).toContain('- pages:');

    const withGsc = buildSystemPrompt({
      ...base,
      selfHosted: false,
      searchConsole: true,
    });
    expect(withGsc).toContain('- seo:');
    expect(withGsc).toContain('- settingsGsc:');
  });

  test('the launch hint lands at the end', () => {
    const prompt = buildSystemPrompt({
      ...base,
      selfHosted: false,
      hint: { page: 'profile', profileId: 'p1' },
    });
    expect(
      prompt.endsWith(
        'They were viewing profile p1; get_profile defaults to it.'
      )
    ).toBe(true);
  });
});
