import type {
  ApiDomainErrorResponse,
  ApiValidationErrorResponse,
  MeResponse,
  MobileLoginResponse,
} from '@e-deep/shared';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { InvalidCredentialsError, TooManyAttemptsError } from '../src/common/errors/domain-errors';
import type { ResolvedSession } from '../src/modules/auth/session.service';
import {
  ACCOUNT_ID,
  DIVER_ACCOUNT,
  DIVER_ID,
  DIVER_SESSION,
  EMAIL,
  NEW_TOKEN,
  OTHER_TOKEN,
  PERSISTENT,
  SESSION_ID,
  STAFF_EMAIL,
  TOKEN,
  WEB_COOKIE,
  createAuthTestApp,
  fakes,
  resetFakes,
  sameOrigin,
  setCookies,
} from './support/auth-app';

// The mobile app's sign-in and sign-out (D51, D52, D53) through the real pipeline and global
// guards, on fake services (no database): the token travels in the body then in a Bearer, never in
// a cookie, and the shared account routes answer a mobile caller without any `Set-Cookie`.

const PASSWORD = 'coral reef at dawn, twice';
/** Planted in refused bodies: no error body may echo it (D-26). */
const MARKER = 'zq-echo-marker';
const LOGIN = { email: EMAIL, password: PASSWORD };
const BEARER = `Bearer edm_${TOKEN}`;

const MOBILE_SESSION: ResolvedSession = { ...DIVER_SESSION, audience: 'mobile' };

const SIGNED_IN: MeResponse = {
  account: { email: EMAIL, role: 'diver' },
  diver: {
    id: DIVER_ID,
    firstName: 'Marine',
    lastName: 'Rousseau',
    level: { agency: 'FFESSM', code: 'N2', label: 'Niveau 2' },
    avatarUrl: null,
    handle: null,
    discoverable: false,
  },
  consent: { policyVersion: '2026-11', grantedAt: '2026-11-20T08:00:00.000Z' },
  currentPolicyVersion: '2026-11',
  onboarding: 'complete',
};

const UNAUTHENTICATED: ApiDomainErrorResponse = { statusCode: 401, code: 'unauthenticated' };
const FORBIDDEN: ApiDomainErrorResponse = { statusCode: 403, code: 'forbidden' };

function validationFailed(fieldErrors: Record<string, string[]>): ApiValidationErrorResponse {
  return { statusCode: 400, code: 'validation-failed', fieldErrors };
}

describe('/api/mobile/auth (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createAuthTestApp({ secureCookies: false });
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(resetFakes);

  /** A native client: neither `Origin` nor `Sec-Fetch-Site`, like the app's HTTP stack. */
  const native = () => request(app.getHttpServer());

  /** A Bearer resolving to a live mobile session. */
  function signInMobile(session: ResolvedSession = MOBILE_SESSION): void {
    fakes.sessions.resolve.mockImplementation((token: string, audience: string) =>
      Promise.resolve(token === TOKEN && audience === 'mobile' ? session : null),
    );
  }

  describe('POST /api/mobile/auth/login', () => {
    beforeEach(() => {
      fakes.authentication.loginDiver.mockResolvedValue({
        account: DIVER_ACCOUNT,
        session: PERSISTENT,
      });
    });

    it('200 without Origin nor Sec-Fetch-Site (@NativeClient): token, expiry and identity, no cookie', async () => {
      const response = await native().post('/api/mobile/auth/login').send(LOGIN).expect(200);

      expect(response.body).toStrictEqual({
        token: `edm_${NEW_TOKEN}`,
        expiresAt: PERSISTENT.expiresAt.toISOString(),
        me: SIGNED_IN,
      } satisfies MobileLoginResponse);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(fakes.authentication.loginDiver).toHaveBeenCalledWith({
        audience: 'mobile',
        ...LOGIN,
        ip: '127.0.0.1',
        replacedTokens: [],
      });
    });

    it('accepted from a same-origin browser request too', async () => {
      await sameOrigin(app).post('/api/mobile/auth/login').send(LOGIN).expect(200);
    });

    it.each<[string, Record<string, string>]>([
      ['Sec-Fetch-Site: cross-site', { 'Sec-Fetch-Site': 'cross-site' }],
      ['Sec-Fetch-Site: same-site', { 'Sec-Fetch-Site': 'same-site' }],
      ['an Origin that is not allowed', { Origin: 'https://evil.example' }],
    ])('403 forbidden with %s: a browser page cannot sign in', async (_case, headers) => {
      const response = await native()
        .post('/api/mobile/auth/login')
        .set(headers)
        .send(LOGIN)
        .expect(403);

      expect(response.body).toStrictEqual(FORBIDDEN);
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(fakes.authentication.loginDiver).not.toHaveBeenCalled();
    });

    it('rotates: a well-formed Bearer already presented is handed over, prefix stripped', async () => {
      await native()
        .post('/api/mobile/auth/login')
        .set('Authorization', BEARER)
        .send(LOGIN)
        .expect(200);

      expect(fakes.authentication.loginDiver).toHaveBeenCalledWith(
        expect.objectContaining({ audience: 'mobile', replacedTokens: [TOKEN] }),
      );
    });

    it.each<[string, Record<string, string>]>([
      ['a web cookie', { Cookie: WEB_COOKIE, 'Sec-Fetch-Site': 'same-origin' }],
      ['an admin cookie', { Cookie: `edeep_admin_sid=${TOKEN}`, 'Sec-Fetch-Site': 'same-origin' }],
      ['a malformed Authorization', { Authorization: `Bearer ${TOKEN}` }],
      [
        'a Bearer next to a session cookie',
        {
          Authorization: BEARER,
          Cookie: `edeep_sid=${OTHER_TOKEN}`,
          'Sec-Fetch-Site': 'same-origin',
        },
      ],
    ])('never revokes anything else presented: %s', async (_case, headers) => {
      await native().post('/api/mobile/auth/login').set(headers).send(LOGIN).expect(200);

      expect(fakes.authentication.loginDiver).toHaveBeenCalledWith(
        expect.objectContaining({ replacedTokens: [] }),
      );
    });

    it('401 invalid-credentials (wrong password, staff account): no-store, no cookie', async () => {
      fakes.authentication.loginDiver.mockRejectedValue(new InvalidCredentialsError());

      const response = await native()
        .post('/api/mobile/auth/login')
        .send({ email: STAFF_EMAIL, password: `${MARKER} wrong` })
        .expect(401);

      expect(response.body).toStrictEqual({ statusCode: 401, code: 'invalid-credentials' });
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(response.text).not.toContain(MARKER);
    });

    it('429 too-many-attempts with Retry-After, like the web', async () => {
      fakes.authentication.loginDiver.mockRejectedValue(new TooManyAttemptsError(20));

      const response = await native().post('/api/mobile/auth/login').send(LOGIN).expect(429);

      expect(response.body).toStrictEqual({ statusCode: 429, code: 'too-many-attempts' });
      expect(response.headers['retry-after']).toBe('20');
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('500 without any token when the answer cannot be built after the session was opened', async () => {
      fakes.onboarding.stateOf.mockRejectedValue(new Error('database down'));

      const response = await native().post('/api/mobile/auth/login').send(LOGIN).expect(500);

      expect(response.text).not.toContain(NEW_TOKEN);
      expect(response.headers['set-cookie']).toBeUndefined();
    });

    it.each<[string, Record<string, unknown>, Record<string, string[]>]>([
      [
        'a rememberMe (mobile sessions are always long)',
        { ...LOGIN, rememberMe: true },
        { _unknown: ['unknown'] },
      ],
      ['a missing email', { password: PASSWORD }, { email: ['required'] }],
      ['an email that is not one', { ...LOGIN, email: `${MARKER}@` }, { email: ['format'] }],
      [
        'a password of 129 characters',
        { ...LOGIN, password: `${MARKER}${'p'.repeat(115)}` },
        { password: ['too-long'] },
      ],
    ])('400 for %s, no-store, without calling the service', async (_case, body, fieldErrors) => {
      const response = await native().post('/api/mobile/auth/login').send(body).expect(400);

      expect(response.body).toStrictEqual(validationFailed(fieldErrors));
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.text).not.toContain(MARKER);
      expect(fakes.authentication.loginDiver).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/mobile/auth/logout', () => {
    it('204: the caller’s session ended, no-store, no cookie', async () => {
      signInMobile();

      const response = await native()
        .post('/api/mobile/auth/logout')
        .set('Authorization', BEARER)
        .expect(204);

      expect(fakes.authentication.signOutSession).toHaveBeenCalledWith(ACCOUNT_ID, SESSION_ID);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['set-cookie']).toBeUndefined();
    });

    it('204 before onboarding: signing out always works', async () => {
      signInMobile();
      fakes.onboarding.statusOf.mockResolvedValue('profile-required');

      await native().post('/api/mobile/auth/logout').set('Authorization', BEARER).expect(204);

      expect(fakes.authentication.signOutSession).toHaveBeenCalled();
    });

    it.each<[string, Record<string, string>]>([
      // From a page (without one, a credential-less request is not a native client: 403 first).
      ['without any credential', { 'Sec-Fetch-Site': 'same-origin' }],
      [
        'with a web cookie (mobile audience only)',
        { Cookie: WEB_COOKIE, 'Sec-Fetch-Site': 'same-origin' },
      ],
      // From a page: without it, a malformed Authorization is no native client (403 first).
      [
        'with a malformed Bearer',
        { Authorization: `Bearer ${TOKEN}`, 'Sec-Fetch-Site': 'same-origin' },
      ],
    ])('401 unauthenticated %s', async (_case, headers) => {
      signInMobile();
      fakes.sessions.resolve.mockResolvedValueOnce(DIVER_SESSION);

      const response = await native().post('/api/mobile/auth/logout').set(headers).expect(401);

      expect(response.body).toStrictEqual(UNAUTHENTICATED);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(fakes.authentication.signOutSession).not.toHaveBeenCalled();
    });
  });

  describe('shared account routes called with a Bearer', () => {
    it('POST /api/auth/logout-all: 204, every session ended, no Set-Cookie', async () => {
      signInMobile();

      const response = await native()
        .post('/api/auth/logout-all')
        .set('Authorization', BEARER)
        .expect(204);

      expect(fakes.authentication.signOutEverywhere).toHaveBeenCalledWith(ACCOUNT_ID);
      expect(setCookies(response.headers['set-cookie'])).toEqual([]);
    });

    it('DELETE /api/me: 204, account deleted, no Set-Cookie', async () => {
      signInMobile();
      fakes.accounts.deleteAccount.mockResolvedValue(undefined);

      const response = await native()
        .delete('/api/me')
        .set('Authorization', BEARER)
        .send({ password: PASSWORD })
        .expect(204);

      expect(fakes.accounts.deleteAccount).toHaveBeenCalled();
      expect(setCookies(response.headers['set-cookie'])).toEqual([]);
    });

    it('PUT /api/me/password: 401, web only (D59), nothing changed', async () => {
      signInMobile();

      const response = await native()
        .put('/api/me/password')
        .set('Authorization', BEARER)
        .send({ currentPassword: PASSWORD, newPassword: 'night dive under the full moon' })
        .expect(401);

      expect(response.body).toStrictEqual(UNAUTHENTICATED);
      expect(fakes.accounts.changePassword).not.toHaveBeenCalled();
      expect(fakes.sessions.resolve).not.toHaveBeenCalled();
    });

    it('GET /api/me: 200 with a Bearer, no Set-Cookie', async () => {
      signInMobile();

      const response = await native().get('/api/me').set('Authorization', BEARER).expect(200);

      expect(response.body).toStrictEqual(SIGNED_IN);
      expect(response.headers['set-cookie']).toBeUndefined();
    });
  });
});
