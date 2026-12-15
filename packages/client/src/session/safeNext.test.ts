import { describe, expect, it } from 'vitest';
import { parseUrl } from '../platform';
import { MAX_NEXT_LENGTH, safeNext, type NextPolicy } from './safeNext';

const policy: NextPolicy = {
  defaultNext: '/dashboard',
  refusedPages: ['/login', '/logout', '/signup', '/welcome', '/consent'],
};
const next = (value: string | null | undefined) => safeNext(value, policy);

describe('safeNext', () => {
  it.each(['/dives', '/dives/d127?from=log#notes', '/sites/s1', '/dashboard?state=empty'])(
    'keeps the internal path %s',
    (path) => {
      expect(next(path)).toBe(path);
    },
  );

  it.each([
    ['nothing', null],
    ['undefined', undefined],
    ['an empty value', ''],
    ['a protocol-relative URL', '//evil.com'],
    ['a protocol-relative URL with a path', '//evil.com/dashboard'],
    ['a backslash host', '/\\evil.com'],
    ['a backslash further on', '/dives\\..\\evil'],
    ['an https URL', 'https://evil.com/dashboard'],
    ['an http URL', 'http://evil.com'],
    ['a javascript: URL', 'javascript:alert(1)'],
    ['a relative path', 'dives'],
    ['a tab hiding a second slash', '/\t/evil.com'],
    ['a newline', '/dives\n'],
    ['a NUL', '/dives\u0000'],
    ['a DEL', '/dives\u007f'],
    ['a dot segment hiding a second slash', '/.//evil.com'],
    ['a parent segment hiding a second slash', '/a/..//evil.com'],
    ['an encoded parent segment hiding a second slash', '/%2e%2e//evil.com'],
    ['an encoded parent segment further on', '/a/%2e%2e//evil'],
    ['a mixed parent segment', '/.%2e//evil'],
    ['the login page', '/login?next=%2Fdives'],
    ['the logout page', '/logout'],
    ['the sign-up page', '/signup'],
    ['an onboarding page', '/welcome'],
    ['the consent page', '/consent'],
    ['a sub-path of a refused page', '/consent/x'],
    ['a very long value', `/dives?q=${'a'.repeat(MAX_NEXT_LENGTH)}`],
  ])('falls back to the default page for %s', (_label, value) => {
    expect(next(value)).toBe(policy.defaultNext);
  });

  it('returns the normalised path', () => {
    expect(next('/a/../dives/./d127?x=1#n')).toBe('/dives/d127?x=1#n');
  });

  // Encoded slashes and backslashes are not decoded by URL parsers: they stay in one segment.
  it.each([
    ['/%2F%2Fevil.com', '/%2F%2Fevil.com'],
    ['/%5Cevil.com', '/%5Cevil.com'],
    ['/%2e%2e/%2fevil.com', '/%2fevil.com'],
  ])('keeps %s an internal path', (value, expected) => {
    const result = next(value);
    expect(result).toBe(expected);
    expect(parseUrl(result, 'http://app.test').origin).toBe('http://app.test');
  });

  it('keeps an invitation, its token included (/invite/:token, D78)', () => {
    const path = '/invite/Qm8rT2xV9kL4pZ7w-_Qm8rT2xV9kL4pZ7wQm8rT2xV9';
    expect(next(path)).toBe(path);
  });

  it('keeps a page whose name only starts like a refused page', () => {
    expect(next('/logbook')).toBe('/logbook');
    expect(next('/logins')).toBe('/logins');
  });

  it('accepts a value of the maximum length', () => {
    const path = `/dives?q=${'a'.repeat(MAX_NEXT_LENGTH - '/dives?q='.length)}`;
    expect(next(path)).toBe(path);
  });

  it('follows the policy it is given', () => {
    const staff: NextPolicy = {
      defaultNext: '/',
      refusedPages: ['/login', '/logout', '/forbidden'],
    };

    expect(safeNext('/forbidden', staff)).toBe('/');
    expect(safeNext('/welcome', staff)).toBe('/welcome');
    expect(safeNext('//evil.com', staff)).toBe('/');
  });
});
