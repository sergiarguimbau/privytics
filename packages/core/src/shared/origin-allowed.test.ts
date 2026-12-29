import { describe, expect, it } from 'bun:test';
import { isOriginAllowed } from './origin-allowed';

describe('isOriginAllowed', () => {
  it('matches an exact origin, ignoring protocol, www and trailing slash', () => {
    expect(isOriginAllowed(['https://www.foo.com/'], 'https://foo.com')).toBe(
      true
    );
    expect(isOriginAllowed(['foo.com'], 'https://bar.com')).toBe(false);
  });

  it('matches subdomains of a wildcard entry on any port', () => {
    expect(isOriginAllowed(['*.foo.com'], 'https://app.foo.com')).toBe(true);
    expect(isOriginAllowed(['*.foo.com'], 'https://a.b.foo.com')).toBe(true);
    expect(isOriginAllowed(['*.foo.com'], 'http://app.foo.com:3000')).toBe(
      true
    );
  });

  it('requires the whole host to match a wildcard entry', () => {
    for (const origin of [
      'https://app.foo.com.evil.com',
      'https://evil.com/?app.foo.com',
      'https://evil-foo.com',
      'https://foo.com',
    ]) {
      expect([origin, isOriginAllowed(['*.foo.com'], origin)]).toEqual([
        origin,
        false,
      ]);
    }
  });

  it('honours a port in a wildcard entry', () => {
    expect(isOriginAllowed(['localhost:*'], 'http://localhost:5173')).toBe(
      true
    );
    expect(isOriginAllowed(['*.foo.com:8080'], 'https://a.foo.com:3000')).toBe(
      false
    );
    expect(isOriginAllowed(['*.foo.com:8080'], 'https://a.foo.com')).toBe(
      false
    );
  });

  it('counts the default port, which a URL leaves out, as any port', () => {
    const entry = ['http://localhost:*'];
    expect(isOriginAllowed(entry, 'http://localhost')).toBe(true);
    expect(isOriginAllowed(entry, 'https://localhost')).toBe(true);
    expect(isOriginAllowed(entry, 'http://localhost.evil.com')).toBe(false);
    expect(isOriginAllowed(entry, 'http://localhost.evil.com:80')).toBe(false);
  });

  it('takes any address of the own computer or network for localhost', () => {
    const local = [
      'http://127.0.0.1:8000',
      'http://[::1]:5173',
      'http://192.168.1.35:3000',
      'http://10.0.0.7',
      'http://172.20.10.2:3000',
      'https://myapp.test',
      'http://myapp.localhost:3000',
      'http://my-mac.local:3000',
    ];
    const elsewhere = [
      'http://127.0.0.1.evil.com',
      'http://192.168.1.35.evil.com:3000',
      'http://172.32.0.1',
      'http://8.8.8.8',
      'https://myapp.test.com',
      'https://localtest.example',
    ];
    const allowed = (cors: string[], origins: string[]) =>
      origins.filter((origin) => isOriginAllowed(cors, origin));
    expect(allowed(['https://foo.com', 'http://localhost:*'], local)).toEqual(
      local
    );
    expect(allowed(['http://localhost:*'], elsewhere)).toEqual([]);
    // Without localhost in the list, nothing local gets in.
    expect(allowed(['https://foo.com'], local)).toEqual([]);
    expect(allowed(['http://127.0.0.1:8000'], local)).toEqual([
      'http://127.0.0.1:8000',
    ]);
    // A port in the entry still counts.
    expect(allowed(['http://localhost:3000'], local)).toEqual([
      'http://192.168.1.35:3000',
      'http://172.20.10.2:3000',
      'http://myapp.localhost:3000',
      'http://my-mac.local:3000',
    ]);
  });

  it('treats regex syntax in an entry as literal text', () => {
    expect(isOriginAllowed(['*.fo+.com'], 'https://a.fooo.com')).toBe(false);
    expect(isOriginAllowed(['(a+)+*'], `https://${'a'.repeat(5000)}!`)).toBe(
      false
    );
  });

  it('allows any origin for *, but not a missing one', () => {
    expect(isOriginAllowed(['*'], 'https://anything.dev')).toBe(true);
    expect(isOriginAllowed(['*'], undefined)).toBe(false);
  });
});
