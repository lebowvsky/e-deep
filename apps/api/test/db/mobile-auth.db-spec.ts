// First: the environment of `AppModule` (see the file).
import { resetDatabaseBeforeBoot, restoreEnvironment } from './support/app-environment';
import type {
  CertificationLevelListResponse,
  MeResponse,
  MobileLoginResponse,
} from '@e-deep/shared';
import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Response } from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { CLOCK, type Clock } from '../../src/common/time/clock';
import { configureApp } from '../../src/configure-app';
import { AccountProvisioningService } from '../../src/modules/accounts/account-provisioning.service';
import { Account } from '../../src/modules/accounts/account.entity';
import { AuthEvent } from '../../src/modules/auth/auth-event.entity';
import { LOGIN_THROTTLE_RULES, LoginThrottle } from '../../src/modules/auth/login-throttle';
import { Session } from '../../src/modules/auth/session.entity';
import { hasErrorCode } from '../support/route-inventory';
import { selectRows } from './support/sql';
import { resetDatabase } from './support/test-database';

// The mobile audience end to end (D51 to D53, lot 2): `POST /api/mobile/auth/login` and
// `/logout` through the whole `AppModule` on the `_test` database, the Bearer on the shared routes,
// and the revocations that reach a mobile session from the web. The wall clock is injected
// (`CLOCK`) for the expiries. The IP buckets are widened so that the suite never hits them; the
// per-email one is the real one (each test uses its own emails).

const PASSWORD = 'tidal lantern 1987 quietly';
const NEW_PASSWORD = 'night dive under the full moon';
const DAY_MS = 86_400_000;
const NOW = new Date('2026-12-15T10:00:00.000Z');
const INVALID_CREDENTIALS = { statusCode: 401, code: 'invalid-credentials' };
const TOKEN_PATTERN = /^edm_[A-Za-z0-9_-]{43}$/;

describe('mobile audience (e2e, database)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  let levelId = '';
  let emailCount = 0;
  const clock: Clock = { now: () => NOW };

  const server = () => request(app.getHttpServer());
  /** A browser request of one of our pages. */
  const browser = {
    post: (path: string, cookie: string, body: object = {}) =>
      server().post(path).set('Cookie', cookie).set('Sec-Fetch-Site', 'same-origin').send(body),
    put: (path: string, cookie: string, body: object) =>
      server().put(path).set('Cookie', cookie).set('Sec-Fetch-Site', 'same-origin').send(body),
  };
  /** A request of the app: a Bearer, neither `Origin` nor `Sec-Fetch-Site`. */
  const mobile = {
    get: (path: string, token: string) =>
      server().get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, token: string, body: object = {}) =>
      server().post(path).set('Authorization', `Bearer ${token}`).send(body),
    delete: (path: string, token: string, body: object) =>
      server().delete(path).set('Authorization', `Bearer ${token}`).send(body),
  };

  beforeAll(async () => {
    await resetDatabaseBeforeBoot();
    const wide = { capacity: 1_000, refillIntervalMs: 1_000 };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CLOCK)
      .useValue(clock)
      .overrideProvider(LoginThrottle)
      .useValue(new LoginThrottle({ rules: { ...LOGIN_THROTTLE_RULES, ip: wide, nativeIp: wide } }))
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app, { trustProxy: 0 });
    await app.init();
    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
    restoreEnvironment();
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
    const levels = await server().get('/api/certification-levels').expect(200);
    levelId = (levels.body as CertificationLevelListResponse).levels[0]?.id ?? '';
  });

  function nextEmail(): string {
    emailCount += 1;
    return `diver-${emailCount}@example.test`;
  }

  /** `name=value` of the web cookie set by `response`. */
  function webCookieOf(response: Response): string {
    const header: unknown = response.headers['set-cookie'];
    const lines = Array.isArray(header) ? header.filter((line) => typeof line === 'string') : [];
    const line = lines.find((candidate) => candidate.startsWith('edeep_sid='));
    if (line === undefined) {
      throw new Error('No web cookie');
    }
    return line.split(';')[0] ?? '';
  }

  /** Signs a diver up on the web; `onboarded`: `/welcome` completed too. Returns the web cookie. */
  async function diver(email: string, { onboarded = true } = {}): Promise<string> {
    const response = await server()
      .post('/api/auth/register')
      .set('Sec-Fetch-Site', 'same-origin')
      .send({ firstName: 'Marine', email, password: PASSWORD })
      .expect(201);
    const cookie = webCookieOf(response);
    if (onboarded) {
      await browser
        .post('/api/me/onboarding', cookie, {
          lastName: 'Rousseau',
          certificationLevelId: levelId,
          healthDataConsent: true,
          policyVersion: '2026-11',
        })
        .expect(200);
    }
    return cookie;
  }

  function mobileLogin(email: string, password = PASSWORD) {
    return server().post('/api/mobile/auth/login').send({ email, password });
  }

  /** The token of a successful mobile login. */
  async function mobileTokenOf(email: string): Promise<string> {
    const response = await mobileLogin(email).expect(200);
    return (response.body as MobileLoginResponse).token;
  }

  async function sessionsOf(email: string): Promise<Session[]> {
    const account = await dataSource.manager.findOneByOrFail(Account, { email });
    return dataSource.manager.findBy(Session, { accountId: account.id });
  }

  async function eventTypesOf(email: string): Promise<string[]> {
    const account = await dataSource.manager.findOneByOrFail(Account, { email });
    const events = await dataSource.manager.find(AuthEvent, {
      where: { accountId: account.id },
      order: { occurredAt: 'ASC' },
    });
    return events.map((event) => event.type);
  }

  describe('POST /api/mobile/auth/login', () => {
    it('200: an edm_ token, its absolute expiry (180 days) and the identity; no cookie', async () => {
      const email = nextEmail();
      await diver(email);

      const response = await mobileLogin(email).expect(200);

      const body = response.body as MobileLoginResponse;
      expect(body.token).toMatch(TOKEN_PATTERN);
      expect(body.expiresAt).toBe(new Date(NOW.getTime() + 180 * DAY_MS).toISOString());
      expect(body.me.account).toEqual({ email, role: 'diver' });
      expect(body.me.onboarding).toBe('complete');
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(response.headers['cache-control']).toBe('no-store');
      const mobileSessions = (await sessionsOf(email)).filter((s) => s.audience === 'mobile');
      expect(mobileSessions).toHaveLength(1);
      // Only the hash of the bare token is stored, never the value handed to the app.
      expect(JSON.stringify(mobileSessions)).not.toContain(body.token.slice('edm_'.length));
      expect(await eventTypesOf(email)).toEqual([
        'account_created',
        'consent_granted',
        'login_succeeded',
      ]);
    });

    it('rotates: a second login presenting the Bearer ends the first session', async () => {
      const email = nextEmail();
      await diver(email);
      const first = await mobileTokenOf(email);

      const second = await server()
        .post('/api/mobile/auth/login')
        .set('Authorization', `Bearer ${first}`)
        .send({ email, password: PASSWORD })
        .expect(200);

      const token = (second.body as MobileLoginResponse).token;
      expect(token).not.toBe(first);
      await mobile.get('/api/me', first).expect(401);
      await mobile.get('/api/me', token).expect(200);
      expect((await sessionsOf(email)).filter((s) => s.audience === 'mobile')).toHaveLength(1);
    });

    it('401 invalid-credentials for staff credentials, like a wrong password', async () => {
      const staffEmail = nextEmail();
      await app
        .get(AccountProvisioningService)
        .createStaffAccount({ role: 'support', email: staffEmail, password: PASSWORD });
      const email = nextEmail();
      await diver(email);

      const staff = await mobileLogin(staffEmail).expect(401);
      const wrong = await mobileLogin(email, 'another long passphrase').expect(401);

      expect(staff.body).toEqual(INVALID_CREDENTIALS);
      expect(wrong.text).toBe(staff.text);
      expect(staff.headers['set-cookie']).toBeUndefined();
      expect(await sessionsOf(staffEmail)).toEqual([]);
      expect(await eventTypesOf(staffEmail)).toEqual(['account_created', 'login_failed']);
    });
  });

  describe('the Bearer on the routes', () => {
    it('GET /api/me: 200 with the same identity as the login', async () => {
      const email = nextEmail();
      await diver(email);
      const login = await mobileLogin(email).expect(200);
      const { token, me } = login.body as MobileLoginResponse;

      const response = await mobile.get('/api/me', token).expect(200);

      expect(response.body as MeResponse).toEqual(me);
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it.each(['/api/dashboard', '/api/admin/me'])(
      '%s: 401 (web-only and admin routes)',
      async (path) => {
        const email = nextEmail();
        await diver(email);
        const token = await mobileTokenOf(email);

        const response = await mobile.get(path, token).expect(401);

        expect(hasErrorCode(response.body, 'unauthenticated')).toBe(true);
      },
    );

    it('a session cookie next to the Bearer: 401, even both valid', async () => {
      const email = nextEmail();
      const cookie = await diver(email);
      const token = await mobileTokenOf(email);

      const response = await mobile.get('/api/me', token).set('Cookie', cookie).expect(401);

      expect(hasErrorCode(response.body, 'unauthenticated')).toBe(true);
    });

    it('403 onboarding-required on the dive log before /welcome; the account routes answer', async () => {
      const email = nextEmail();
      await diver(email, { onboarded: false });
      const login = await mobileLogin(email).expect(200);
      const { token, me } = login.body as MobileLoginResponse;
      expect(me.onboarding).toBe('profile-required');

      const response = await mobile.get('/api/dives', token).expect(403);

      expect(hasErrorCode(response.body, 'onboarding-required')).toBe(true);
      await mobile.get('/api/me', token).expect(200);
    });

    it('403 consent-required without a current consent, until the native re-consent', async () => {
      const email = nextEmail();
      await diver(email);
      const token = await mobileTokenOf(email);
      const account = await dataSource.manager.findOneByOrFail(Account, { email });
      await dataSource.query(
        'UPDATE consents SET withdrawn_at = now() WHERE diver_id = $1 AND withdrawn_at IS NULL',
        [account.diverId],
      );
      await dataSource.query(
        `INSERT INTO consents (diver_id, purpose, policy_version) VALUES ($1, 'health_data_processing', '2025-01')`,
        [account.diverId],
      );

      const refused = await mobile.get('/api/dives', token).expect(403);

      expect(hasErrorCode(refused.body, 'consent-required')).toBe(true);
      await mobile
        .post('/api/me/consents', token, {
          purpose: 'health_data_processing',
          policyVersion: '2026-11',
        })
        .expect(201);
      await mobile.get('/api/dives', token).expect(200);
    });
  });

  describe('the online writes are web-only (plan mobile-foundations §2.2)', () => {
    /** Shaped like an id, nobody's: the refusal comes before any lookup. */
    const ID = '01900000-0000-7000-8000-0000000000dd';

    it.each<[string, 'post' | 'put' | 'delete', string]>([
      ['POST /api/dives', 'post', '/api/dives'],
      ['PUT /api/dives/:id', 'put', `/api/dives/${ID}`],
      ['POST /api/sites', 'post', '/api/sites'],
      ['PUT /api/sites/:id', 'put', `/api/sites/${ID}`],
      ['DELETE /api/sites/:id', 'delete', `/api/sites/${ID}`],
      ['POST /api/me/onboarding', 'post', '/api/me/onboarding'],
      ['PUT /api/me/handle', 'put', '/api/me/handle'],
      ['POST /api/connections/requests', 'post', '/api/connections/requests'],
      ['POST /api/blocks', 'post', '/api/blocks'],
      ['POST /api/shares/:id/decline', 'post', `/api/shares/${ID}/decline`],
    ])('%s with the Bearer: 401, nothing written', async (_route, method, path) => {
      const email = nextEmail();
      await diver(email);
      const token = await mobileTokenOf(email);

      const agent = server();
      const response = await agent[method](path)
        .set('Authorization', `Bearer ${token}`)
        .send({})
        .expect(401);

      expect(hasErrorCode(response.body, 'unauthenticated')).toBe(true);
      expect(response.headers['cache-control']).toBe('no-store');
      for (const table of ['dive_events', 'dive_sites', 'diver_connections', 'diver_blocks']) {
        const [row] = await selectRows<{ count: number }>(
          dataSource,
          `SELECT count(*)::int AS count FROM ${table}`,
        );
        expect([table, row?.count]).toEqual([table, 0]);
      }
      // The session itself is untouched: a refused audience is no sign-out.
      await mobile.get('/api/me', token).expect(200);
    });

    it('POST /api/me/consents stays shared: 201 with the Bearer', async () => {
      const email = nextEmail();
      await diver(email);
      const token = await mobileTokenOf(email);

      const response = await mobile
        .post('/api/me/consents', token, {
          purpose: 'health_data_processing',
          policyVersion: '2026-11',
        })
        .expect(201);

      expect((response.body as MeResponse).consent?.policyVersion).toBe('2026-11');
      expect(response.headers['set-cookie']).toBeUndefined();
    });
  });

  describe('sign-out and revocations', () => {
    it('POST /api/mobile/auth/logout: 204, no cookie, logout traced, the Bearer is dead', async () => {
      const email = nextEmail();
      const cookie = await diver(email);
      const token = await mobileTokenOf(email);

      const response = await mobile.post('/api/mobile/auth/logout', token).expect(204);

      expect(response.headers['set-cookie']).toBeUndefined();
      expect(response.headers['cache-control']).toBe('no-store');
      await mobile.get('/api/me', token).expect(401);
      await mobile.post('/api/mobile/auth/logout', token).expect(401);
      expect((await eventTypesOf(email)).at(-1)).toBe('logout');
      // The web session of the same diver is untouched.
      await server().get('/api/me').set('Cookie', cookie).expect(200);
    });

    it('POST /api/mobile/auth/logout works before /welcome', async () => {
      const email = nextEmail();
      await diver(email, { onboarded: false });
      const token = await mobileTokenOf(email);

      await mobile.post('/api/mobile/auth/logout', token).expect(204);
      await mobile.get('/api/me', token).expect(401);
    });

    it('logout-all from the web ends the mobile session', async () => {
      const email = nextEmail();
      const cookie = await diver(email);
      const token = await mobileTokenOf(email);

      await browser.post('/api/auth/logout-all', cookie).expect(204);

      await mobile.get('/api/me', token).expect(401);
    });

    it('logout-all from the mobile: 204 without Set-Cookie, every session ended', async () => {
      const email = nextEmail();
      const cookie = await diver(email);
      const token = await mobileTokenOf(email);

      const response = await mobile.post('/api/auth/logout-all', token).expect(204);

      expect(response.headers['set-cookie']).toBeUndefined();
      await mobile.get('/api/me', token).expect(401);
      await server().get('/api/me').set('Cookie', cookie).expect(401);
      expect(await sessionsOf(email)).toEqual([]);
    });

    it('a password change on the web ends the mobile session', async () => {
      const email = nextEmail();
      const cookie = await diver(email);
      const token = await mobileTokenOf(email);

      const changed = await browser
        .put('/api/me/password', cookie, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD })
        .expect(204);

      await mobile.get('/api/me', token).expect(401);
      // The web caller keeps its session, under the rotated cookie.
      await server().get('/api/me').set('Cookie', webCookieOf(changed)).expect(200);
    });

    it('PUT /api/me/password with the Bearer: 401, the password unchanged', async () => {
      const email = nextEmail();
      await diver(email);
      const token = await mobileTokenOf(email);

      await server()
        .put('/api/me/password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })
        .expect(401);

      await mobile.get('/api/me', token).expect(200);
      await mobileLogin(email).expect(200);
    });

    it('DELETE /api/me from the mobile: 204 without Set-Cookie, the account gone', async () => {
      const email = nextEmail();
      await diver(email);
      const token = await mobileTokenOf(email);

      const response = await mobile.delete('/api/me', token, { password: PASSWORD }).expect(204);

      expect(response.headers['set-cookie']).toBeUndefined();
      await mobile.get('/api/me', token).expect(401);
      expect(await dataSource.manager.countBy(Account, { email })).toBe(0);
    });
  });
  describe('logs (D40, ARCHITECTURE §9)', () => {
    /** D40: every log is an event name, optionally with a reason code; nothing else. */
    const LOG_LINE = /^[a-z_]+( reason=[a-z-]+)?$/;

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('a mobile sign-in, Bearer requests (accepted and refused) and the sign-out log no token, email nor id', async () => {
      const email = nextEmail();
      await diver(email);
      const spies = [
        ...(['log', 'warn', 'error', 'debug', 'verbose', 'fatal'] as const).map((level) =>
          jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined),
        ),
        ...(['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
          jest.spyOn(console, level).mockImplementation(() => undefined),
        ),
      ];

      await mobileLogin(email, 'another long passphrase').expect(401);
      const login = await mobileLogin(email).expect(200);
      const { token, me } = login.body as MobileLoginResponse;
      await mobile.get('/api/me', token).expect(200);
      await mobile.get('/api/dives', token).expect(200);
      // Refused: a web-only route, a malformed form of the same token, a write of the web.
      await mobile.get('/api/dashboard', token).expect(401);
      await mobile.get('/api/me', token.slice('edm_'.length)).expect(401);
      await mobile.post('/api/dives', token).expect(401);
      const sessionIds = (await sessionsOf(email)).map((session) => session.id);
      await mobile.post('/api/mobile/auth/logout', token).expect(204);
      await mobile.get('/api/me', token).expect(401);

      const messages = spies.flatMap((spy) =>
        spy.mock.calls.flatMap((call: unknown[]) => call.map((part) => String(part))),
      );
      const account = await dataSource.manager.findOneByOrFail(Account, { email });
      const secrets = [
        token,
        token.slice('edm_'.length),
        email,
        account.id,
        me.diver.id,
        ...sessionIds,
      ];
      // Something was logged (the sign-ins and the sign-out), so the check below is not vacuous.
      expect(messages).toEqual(expect.arrayContaining(['login_succeeded', 'logout']));
      for (const message of messages) {
        expect(message).toMatch(LOG_LINE);
        expect(secrets.filter((secret) => message.includes(secret))).toEqual([]);
      }
    });
  });
});
