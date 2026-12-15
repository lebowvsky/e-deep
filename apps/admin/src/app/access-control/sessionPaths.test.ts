import { describe, expect, it } from 'vitest';
import { safeNext } from '@e-deep/client/session';
import { DEFAULT_NEXT, loginPath, NEXT_POLICY, pathOf } from './sessionPaths';

// The checks of `safeNext` are tested in `@e-deep/client/session`; here, the admin's policy.
describe('NEXT_POLICY', () => {
  it('defaults to the home page', () => {
    expect(DEFAULT_NEXT).toBe('/');
    expect(safeNext('//evil.com', NEXT_POLICY)).toBe('/');
  });

  it.each(['/login?next=%2Faccounts', '/logout', '/forbidden'])(
    'refuses the session page %s',
    (value) => {
      expect(safeNext(value, NEXT_POLICY)).toBe(DEFAULT_NEXT);
    },
  );

  it.each(['/', '/accounts', '/accounts/a1?tab=sessions#log', '/logins'])(
    'keeps the internal path %s',
    (path) => {
      expect(safeNext(path, NEXT_POLICY)).toBe(path);
    },
  );
});

describe('loginPath', () => {
  it('carries the page left in `next`', () => {
    expect(loginPath('/accounts?tab=1')).toBe('/login?next=%2Faccounts%3Ftab%3D1');
  });

  it('carries nothing for the home page', () => {
    expect(loginPath('/')).toBe('/login');
  });
});

describe('pathOf', () => {
  it('keeps the path, query and hash of a URL', () => {
    expect(pathOf('http://admin.test/accounts?tab=1#log')).toBe('/accounts?tab=1#log');
  });
});
