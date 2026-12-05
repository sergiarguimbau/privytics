import { describe, expect, test } from 'bun:test';
import { clientTools } from './client-tools';

function acceptsRoute(searchConsole: boolean, route: string): boolean {
  const schema = clientTools(searchConsole).navigate.inputSchema as {
    safeParse: (value: unknown) => { success: boolean };
  };
  return schema.safeParse({ route }).success;
}

describe('navigate', () => {
  test('offers no Search Console page where it cannot be connected', () => {
    expect(acceptsRoute(false, 'seo')).toBe(false);
    expect(acceptsRoute(false, 'settingsGsc')).toBe(false);
    expect(acceptsRoute(false, 'pages')).toBe(true);
  });

  test('offers the Search Console pages where it can', () => {
    expect(acceptsRoute(true, 'seo')).toBe(true);
    expect(acceptsRoute(true, 'settingsGsc')).toBe(true);
  });
});
