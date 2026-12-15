import { safeNext } from '@e-deep/client/session';
import { describe, expect, it } from 'vitest';
import { DEFAULT_NEXT, NEXT_POLICY } from './sessionPaths';

// The checks of `safeNext` are tested in `@e-deep/client/session`; here, the web's policy.
describe('NEXT_POLICY', () => {
  it('defaults to the dashboard', () => {
    expect(DEFAULT_NEXT).toBe('/dashboard');
    expect(safeNext('//evil.com', NEXT_POLICY)).toBe('/dashboard');
  });

  it.each([
    ['the login page', '/login?next=%2Fdives'],
    ['the logout page', '/logout'],
    ['the sign-up page', '/signup'],
    ['the profile onboarding page', '/welcome'],
    ['the consent page', '/consent'],
  ])('refuses %s', (_label, value) => {
    expect(safeNext(value, NEXT_POLICY)).toBe(DEFAULT_NEXT);
  });

  it.each(['/dives', '/dives/d127?from=log#notes', '/logbook'])(
    'keeps the internal path %s',
    (path) => {
      expect(safeNext(path, NEXT_POLICY)).toBe(path);
    },
  );
});
