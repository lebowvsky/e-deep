import { SESSION_COOKIE_NAMES } from './session-cookie';
import {
  MOBILE_TOKEN_PREFIX,
  hasAuthorization,
  hasSessionCookie,
  mobileToken,
  readSessionCredential,
  type CredentialHeaders,
  type SessionCredential,
} from './session-credential';

const TOKEN = 'Tk1aW1pKUq1Gk0pXs0cH3xqzU8wQe6R2yQm4vN9bL7s';
const OTHER = 'Zz9yX8wV7uT6sR5qP4oN3mL2kJ1iH0gF9eD8cB7aA6b';
const BEARER = `Bearer edm_${TOKEN}`;
const NAMES = SESSION_COOKIE_NAMES.insecure;
const SECURE_NAMES = SESSION_COOKIE_NAMES.secure;

const INVALID: SessionCredential = { kind: 'invalid' };

function headers(authorization?: readonly string[], cookie?: string): CredentialHeaders {
  return { authorization, cookie };
}

describe('readSessionCredential', () => {
  describe('cookie mode (no Authorization header)', () => {
    it.each<[string, string | undefined]>([
      ['no Cookie header', undefined],
      ['other cookies only', 'theme=dark; lang=fr'],
      ['an empty session cookie', 'edeep_sid='],
    ])('none: %s', (_case, cookie) => {
      expect(readSessionCredential(headers(undefined, cookie), NAMES, 'web')).toEqual({
        kind: 'none',
      });
    });

    it('the web cookie on a web route', () => {
      expect(
        readSessionCredential(headers(undefined, `theme=dark; edeep_sid=${TOKEN}`), NAMES, 'web'),
      ).toEqual({ kind: 'cookie', audience: 'web', token: TOKEN });
    });

    it('the admin cookie on an admin route, the web one ignored', () => {
      const cookie = `edeep_sid=${OTHER}; edeep_admin_sid=${TOKEN}`;

      expect(readSessionCredential(headers(undefined, cookie), NAMES, 'admin')).toEqual({
        kind: 'cookie',
        audience: 'admin',
        token: TOKEN,
      });
    });

    it('none: the admin cookie on a web route', () => {
      expect(
        readSessionCredential(headers(undefined, `edeep_admin_sid=${TOKEN}`), NAMES, 'web'),
      ).toEqual({ kind: 'none' });
    });

    it('the configured variant only: an insecure name means nothing in secure mode', () => {
      expect(
        readSessionCredential(headers(undefined, `edeep_sid=${TOKEN}`), SECURE_NAMES, 'web'),
      ).toEqual({ kind: 'none' });
      expect(
        readSessionCredential(headers(undefined, `__Host-edeep_sid=${TOKEN}`), SECURE_NAMES, 'web'),
      ).toEqual({ kind: 'cookie', audience: 'web', token: TOKEN });
    });

    it('one token sent twice is still one identity', () => {
      const cookie = `edeep_sid=${TOKEN}; edeep_sid=${TOKEN}`;

      expect(readSessionCredential(headers(undefined, cookie), NAMES, 'web')).toEqual({
        kind: 'cookie',
        audience: 'web',
        token: TOKEN,
      });
    });

    it('invalid: two different tokens (an ambiguous identity is no identity)', () => {
      const cookie = `edeep_sid=${TOKEN}; edeep_sid=${OTHER}`;

      expect(readSessionCredential(headers(undefined, cookie), NAMES, 'web')).toEqual(INVALID);
    });
  });

  describe('Bearer mode (an Authorization header)', () => {
    it.each(['web', 'admin'] as const)(
      'a well-formed mobile token, prefix stripped (%s route)',
      (audience) => {
        expect(readSessionCredential(headers([BEARER]), NAMES, audience)).toEqual({
          kind: 'bearer',
          token: TOKEN,
        });
      },
    );

    it('ignores the cookies that are not session cookies', () => {
      expect(readSessionCredential(headers([BEARER], 'theme=dark'), NAMES, 'web')).toEqual({
        kind: 'bearer',
        token: TOKEN,
      });
    });

    it.each<[string, readonly string[]]>([
      ['an empty value', ['']],
      ['a lowercase scheme', [`bearer edm_${TOKEN}`]],
      ['an uppercase scheme', [`BEARER edm_${TOKEN}`]],
      ['the Basic scheme', ['Basic dXNlcjpwYXNz']],
      ['the scheme alone', ['Bearer']],
      ['no edm_ prefix', [`Bearer ${TOKEN}`]],
      ['another prefix', [`Bearer edx_${TOKEN}`]],
      ['42 characters', [`Bearer edm_${TOKEN.slice(1)}`]],
      ['44 characters', [`Bearer edm_${TOKEN}A`]],
      ['a character outside base64url', [`Bearer edm_${TOKEN.slice(1)}=`]],
      ['a trailing space', [`${BEARER} `]],
      ['a leading space', [` ${BEARER}`]],
      ['two spaces after the scheme', [`Bearer  edm_${TOKEN}`]],
      ['two headers, both valid', [BEARER, BEARER]],
      ['two headers, one valid', [BEARER, 'Basic x']],
      ['two tokens in one value', [`${BEARER}, ${BEARER}`]],
    ])('invalid: %s', (_case, values) => {
      expect(readSessionCredential(headers(values), NAMES, 'web')).toEqual(INVALID);
    });

    it.each([
      ['the web cookie', `edeep_sid=${TOKEN}`],
      ['the admin cookie', `edeep_admin_sid=${TOKEN}`],
      ['an empty web cookie', 'edeep_sid='],
      ['the web cookie among others', `theme=dark; edeep_sid=${OTHER}`],
    ])('invalid: a valid Bearer next to %s (D52)', (_case, cookie) => {
      expect(readSessionCredential(headers([BEARER], cookie), NAMES, 'web')).toEqual(INVALID);
      expect(readSessionCredential(headers([BEARER], cookie), NAMES, 'admin')).toEqual(INVALID);
    });
  });
});

describe('hasSessionCookie', () => {
  it.each<[string | undefined, boolean]>([
    [undefined, false],
    ['theme=dark', false],
    ['edeep_sid_x=1; EDEEP_SID=2', false],
    [`edeep_sid=${TOKEN}`, true],
    [`edeep_admin_sid=${TOKEN}`, true],
    ['edeep_sid=', true],
    [`__Host-edeep_sid=${TOKEN}`, false],
  ])('%p → %s', (cookie, expected) => {
    expect(hasSessionCookie(cookie, NAMES)).toBe(expected);
  });
});

describe('hasAuthorization', () => {
  it.each<[readonly string[] | undefined, boolean]>([
    [undefined, false],
    [[], false],
    [[''], true],
    [['Basic x'], true],
  ])('%p → %s', (values, expected) => {
    expect(hasAuthorization(values)).toBe(expected);
  });
});

describe('mobileToken', () => {
  it('prefixes the session token with edm_ (D51)', () => {
    expect(MOBILE_TOKEN_PREFIX).toBe('edm_');
    expect(mobileToken(TOKEN)).toBe(`edm_${TOKEN}`);
  });

  it('round-trips: the issued value, sent as a Bearer, reads back as the bare session token', () => {
    expect(readSessionCredential(headers([`Bearer ${mobileToken(TOKEN)}`]), NAMES, 'web')).toEqual({
      kind: 'bearer',
      token: TOKEN,
    });
  });
});
