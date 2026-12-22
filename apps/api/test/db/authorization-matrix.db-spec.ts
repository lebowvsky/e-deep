// First: the environment of `AppModule` (see the file).
import { resetDatabaseBeforeBoot, restoreEnvironment } from './support/app-environment';
import { randomUUID } from 'node:crypto';
import type {
  CertificationLevelListResponse,
  DiveWriteBuddy,
  InviteCodeResponse,
  MeResponse,
  SiteResponse,
  SyncPullResponse,
} from '@e-deep/shared';
import { DiscoveryModule } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Response } from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { createStaffAccountCommand } from '../../src/cli/create-staff-account';
import { SAFE_METHODS } from '../../src/common/auth/origin.guard';
import { configureApp } from '../../src/configure-app';
import { AccountProvisioningService } from '../../src/modules/accounts/account-provisioning.service';
import { Account } from '../../src/modules/accounts/account.entity';
import type { SessionAudience } from '../../src/modules/auth/session-audiences';
import { SessionService } from '../../src/modules/auth/session.service';
import { authenticatorCode, otpauthUriIn } from '../support/authenticator';
import { diveWriteRequest } from '../support/dive-write-request';
import {
  SUPERTEST_METHODS,
  hasErrorCode,
  inventoryRoutes,
  type RouteMethod,
} from '../support/route-inventory';
import { routeAudienceOf } from '../support/route-audiences';
import { siteCreateRequest } from '../support/site-request';
import { selectRows } from './support/sql';
import { resetDatabase } from './support/test-database';

// Cross-cutting authorization tests (docs/plans/auth.md §7): the whole `AppModule` on the `_test`
// database, through `configureApp`, with real accounts. A and B sign up and complete `/welcome`
// through the API, C signs up only, the staff S is created by the `account:create-staff` command
// (its code path, without stdin). B owns a dive, a site and a buddy.
//
// The matrix below is checked against the route inventory: a route without an entry (or an entry
// without a route) fails the suite.

const PASSWORD = 'tidal lantern 1987 quietly';
const STAFF_PASSWORD = 'harbour signal 2031 slowly';
const EMAILS = {
  a: 'alpha@example.test',
  b: 'bravo@example.test',
  c: 'charlie@example.test',
  d: 'delta@example.test',
  s: 'sierra@example.test',
};
const B_SITE_NAME = 'Bravo private reef';
const B_BUDDY_LAST_NAME = 'Bravobuddy';

/**
 * `mobile`: the routes of the mobile audience only (D52). The kind says what a route needs
 * (onboarding or not, a staff role…); which credential reaches it is `ROUTE_AUDIENCES`', checked
 * below for every route × credential (`credentials × routes`).
 */
type RouteKind = 'public' | 'logbook' | 'account' | 'admin' | 'mobile';

/** Ids the matrix paths are built from (B's resources, or A's own site). */
interface Ids {
  readonly diveB: string;
  readonly siteB: string;
  readonly buddyB: string;
  readonly diverB: string;
}

/** A proposal id that exists for nobody. */
const UNKNOWN_SHARE = '01900000-0000-7000-8000-0000000000cc';

/** Shaped like an invitation token, but nobody's. */
const UNKNOWN_TOKEN = 'A'.repeat(43);

interface MatrixEntry {
  readonly kind: RouteKind;
  readonly path: (ids: Ids) => string;
}

const fixed = (path: string) => (): string => path;

/**
 * The credentials of the route × credential matrix (plan mobile-foundations §3, lot 2). Every
 * session one stands for is a live one, of D (diver, onboarded) or S (staff).
 */
const CREDENTIALS = [
  'none',
  'web cookie',
  'mobile Bearer',
  'admin cookie',
  'web cookie + Bearer',
  'malformed Bearer',
  'staff Bearer',
] as const;
type CredentialKind = (typeof CREDENTIALS)[number];

/** The audience a credential authenticates as, when it is a single well-formed one. */
const AUDIENCE_OF: Readonly<Partial<Record<CredentialKind, SessionAudience>>> = {
  'web cookie': 'web',
  'mobile Bearer': 'mobile',
  'admin cookie': 'admin',
};

/**
 * What the public routes answer to the matrix's bodies (`{}`), whatever the credential but the
 * malformed Bearer (see `MALFORMED_BEARER_REFUSED`): they read none (`@Public()`), and those
 * credentials get past the `OriginGuard` (a same-origin page, or a well-formed Bearer without
 * session cookie). The sign-outs answer 204 even when the cookie is another audience's or absent
 * (idempotent); the rest refuse the empty body (400).
 */
const PUBLIC_STATUSES: Readonly<Record<string, number>> = {
  'GET /api/health': 200,
  'GET /api/certification-levels': 200,
  'GET /api/auth/registration': 200,
  'POST /api/auth/register': 400,
  'POST /api/auth/login': 400,
  'POST /api/auth/logout': 204,
  'POST /api/admin/auth/login': 400,
  'POST /api/admin/auth/logout': 204,
  'POST /api/mobile/auth/login': 400,
};

/**
 * The only route a malformed Bearer still reaches with an unsafe method: the `@NativeClient()`
 * one. Elsewhere, an unsafe method without `Origin` nor `Sec-Fetch-Site` passes the `OriginGuard`
 * on a well-formed Bearer only (D52): any other `Authorization` (HTTP Basic is ambient, replayed by
 * a browser cross-site) proves nothing, so it is `403 forbidden` before any session is read.
 */
const NATIVE_CLIENT_ROUTES: ReadonlySet<string> = new Set(['POST /api/mobile/auth/login']);

/** True when the malformed Bearer of the matrix is refused by the `OriginGuard` on `key`. */
function malformedBearerRefused(key: string): boolean {
  return !SAFE_METHODS.has(methodOf(key)) && !NATIVE_CLIENT_ROUTES.has(key);
}

/** Every route of the application, by kind. Must match the inventory exactly. */
const MATRIX: Readonly<Record<string, MatrixEntry>> = {
  'GET /api/health': { kind: 'public', path: fixed('/api/health') },
  'GET /api/certification-levels': { kind: 'public', path: fixed('/api/certification-levels') },
  'GET /api/auth/registration': { kind: 'public', path: fixed('/api/auth/registration') },
  'POST /api/auth/register': { kind: 'public', path: fixed('/api/auth/register') },
  'POST /api/auth/login': { kind: 'public', path: fixed('/api/auth/login') },
  'POST /api/auth/logout': { kind: 'public', path: fixed('/api/auth/logout') },
  'POST /api/admin/auth/login': { kind: 'public', path: fixed('/api/admin/auth/login') },
  'POST /api/admin/auth/logout': { kind: 'public', path: fixed('/api/admin/auth/logout') },
  'POST /api/mobile/auth/login': { kind: 'public', path: fixed('/api/mobile/auth/login') },
  'POST /api/mobile/auth/logout': { kind: 'mobile', path: fixed('/api/mobile/auth/logout') },
  'GET /api/sync/pull': { kind: 'mobile', path: fixed('/api/sync/pull?v=1') },
  'POST /api/sync/push': { kind: 'mobile', path: fixed('/api/sync/push') },
  'GET /api/admin/me': { kind: 'admin', path: fixed('/api/admin/me') },
  'GET /api/me': { kind: 'account', path: fixed('/api/me') },
  'POST /api/me/onboarding': { kind: 'account', path: fixed('/api/me/onboarding') },
  'POST /api/me/consents': { kind: 'account', path: fixed('/api/me/consents') },
  'PUT /api/me/password': { kind: 'account', path: fixed('/api/me/password') },
  'DELETE /api/me': { kind: 'account', path: fixed('/api/me') },
  // Last of the account routes: it ends every session of the caller.
  'POST /api/auth/logout-all': { kind: 'account', path: fixed('/api/auth/logout-all') },
  'GET /api/dashboard': { kind: 'logbook', path: fixed('/api/dashboard') },
  'GET /api/dives': { kind: 'logbook', path: fixed('/api/dives') },
  'GET /api/dives/:id': { kind: 'logbook', path: ({ diveB }) => `/api/dives/${diveB}` },
  'POST /api/dives': { kind: 'logbook', path: fixed('/api/dives') },
  'PUT /api/dives/:id': { kind: 'logbook', path: ({ diveB }) => `/api/dives/${diveB}` },
  'DELETE /api/dives/:id': { kind: 'logbook', path: ({ diveB }) => `/api/dives/${diveB}` },
  'GET /api/sites': { kind: 'logbook', path: fixed('/api/sites') },
  'GET /api/sites/:id': { kind: 'logbook', path: ({ siteB }) => `/api/sites/${siteB}` },
  'POST /api/sites': { kind: 'logbook', path: fixed('/api/sites') },
  'PUT /api/sites/:id': { kind: 'logbook', path: ({ siteB }) => `/api/sites/${siteB}` },
  'POST /api/sites/:id/merge': {
    kind: 'logbook',
    path: ({ siteB }) => `/api/sites/${siteB}/merge`,
  },
  'DELETE /api/sites/:id': { kind: 'logbook', path: ({ siteB }) => `/api/sites/${siteB}` },
  // Connections between divers (D77): complete profile and current consent, like the dive log.
  'GET /api/me/invite-code': { kind: 'logbook', path: fixed('/api/me/invite-code') },
  'POST /api/me/invite-code/rotate': { kind: 'logbook', path: fixed('/api/me/invite-code/rotate') },
  'PUT /api/me/handle': { kind: 'logbook', path: fixed('/api/me/handle') },
  'GET /api/invites/:token': { kind: 'logbook', path: fixed(`/api/invites/${UNKNOWN_TOKEN}`) },
  'POST /api/invites/:token/accept': {
    kind: 'logbook',
    path: fixed(`/api/invites/${UNKNOWN_TOKEN}/accept`),
  },
  'GET /api/divers/search': { kind: 'logbook', path: fixed('/api/divers/search?handle=nobody') },
  'GET /api/connections': { kind: 'logbook', path: fixed('/api/connections') },
  'POST /api/connections/requests': { kind: 'logbook', path: fixed('/api/connections/requests') },
  'POST /api/connections/:diverId/accept': {
    kind: 'logbook',
    path: ({ diverB }) => `/api/connections/${diverB}/accept`,
  },
  'DELETE /api/connections/:diverId': {
    kind: 'logbook',
    path: ({ diverB }) => `/api/connections/${diverB}`,
  },
  'POST /api/connections/:diverId/contact': {
    kind: 'logbook',
    path: ({ diverB }) => `/api/connections/${diverB}/contact`,
  },
  'GET /api/blocks': { kind: 'logbook', path: fixed('/api/blocks') },
  'POST /api/blocks': { kind: 'logbook', path: fixed('/api/blocks') },
  'DELETE /api/blocks/:diverId': { kind: 'logbook', path: ({ diverB }) => `/api/blocks/${diverB}` },
  // Dive proposals (D80).
  'GET /api/shares': { kind: 'logbook', path: fixed('/api/shares') },
  'GET /api/shares/:id': { kind: 'logbook', path: fixed(`/api/shares/${UNKNOWN_SHARE}`) },
  'POST /api/shares/:id/decline': {
    kind: 'logbook',
    path: fixed(`/api/shares/${UNKNOWN_SHARE}/decline`),
  },
  // The bell (D81).
  'GET /api/notifications/count': { kind: 'logbook', path: fixed('/api/notifications/count') },
  // Contacts (D83).
  'GET /api/buddies': { kind: 'logbook', path: fixed('/api/buddies') },
  'PUT /api/buddies/:id/link': {
    kind: 'logbook',
    path: ({ buddyB }) => `/api/buddies/${buddyB}/link`,
  },
};

const routesOf = (...kinds: RouteKind[]): [string][] =>
  Object.entries(MATRIX)
    .filter(([, entry]) => kinds.includes(entry.kind))
    .map(([key]) => [key]);

function methodOf(key: string): RouteMethod {
  const [method] = key.split(' ');
  const known = (['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const).find((m) => m === method);
  if (known === undefined) {
    throw new Error(`Unknown method in ${key}`);
  }
  return known;
}

/** `name=value` of the `Set-Cookie` called `name`, to send back. */
function cookieOf(response: Response, name: string): string {
  const header: unknown = response.headers['set-cookie'];
  const lines = Array.isArray(header) ? header.filter((line) => typeof line === 'string') : [];
  const line = lines.find((candidate) => candidate.startsWith(`${name}=`));
  if (line === undefined) {
    throw new Error(`No ${name} cookie`);
  }
  return line.split(';')[0] ?? '';
}

describe('authorization matrix (db)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  const ids = { diveB: '', siteB: '', siteA: '', buddyB: '', diverA: '', diverB: '' };
  const cookies = { a: '', b: '', c: '', s: '' };
  let levelId = '';

  const server = () => request(app.getHttpServer());
  /** A same-origin browser request of `key`, with `cookie` (none when `undefined`). */
  const callRoute = (key: string, cookie: string | undefined, body: object = {}) => {
    const entry = MATRIX[key];
    if (entry === undefined) {
      throw new Error(`No matrix entry for ${key}`);
    }
    const agent = server();
    const test = agent[SUPERTEST_METHODS[methodOf(key)]](entry.path(ids)).set(
      'Sec-Fetch-Site',
      'same-origin',
    );
    return (cookie === undefined ? test : test.set('Cookie', cookie)).send(body);
  };
  const as = (cookie: string) => ({
    get: (path: string) => server().get(path).set('Cookie', cookie),
    post: (path: string, body: object = {}) =>
      server().post(path).set('Cookie', cookie).set('Sec-Fetch-Site', 'same-origin').send(body),
    put: (path: string, body: object) =>
      server().put(path).set('Cookie', cookie).set('Sec-Fetch-Site', 'same-origin').send(body),
    delete: (path: string, body: object = {}) =>
      server().delete(path).set('Cookie', cookie).set('Sec-Fetch-Site', 'same-origin').send(body),
  });

  async function register(firstName: string, email: string): Promise<string> {
    const response = await server()
      .post('/api/auth/register')
      .set('Sec-Fetch-Site', 'same-origin')
      .send({ firstName, email, password: PASSWORD })
      .expect(201);
    return cookieOf(response, 'edeep_sid');
  }

  async function onboard(cookie: string, lastName: string): Promise<MeResponse> {
    const response = await as(cookie)
      .post('/api/me/onboarding', {
        lastName,
        certificationLevelId: levelId,
        healthDataConsent: true,
        policyVersion: '2026-11',
      })
      .expect(200);
    const me = response.body as MeResponse;
    expect(me.onboarding).toBe('complete');
    return me;
  }

  /** Everything B owns, as stored: a write of A must leave it identical. */
  async function stateOfB(): Promise<unknown> {
    return {
      sites: await selectRows(
        dataSource,
        `SELECT id, name, deleted_at, merged_into_id, updated_at::text
           FROM dive_sites WHERE owner_id = $1 ORDER BY id`,
        [ids.diverB],
      ),
      dives: await selectRows(
        dataSource,
        `SELECT e.id, e.site_id, e.deleted_at, e.updated_at::text, p.max_depth_m, p.updated_at::text AS p_updated_at
           FROM dive_events e JOIN dive_participations p ON p.dive_event_id = e.id
          WHERE p.diver_id = $1 ORDER BY e.id`,
        [ids.diverB],
      ),
      buddies: await selectRows(
        dataSource,
        'SELECT id, last_name, deleted_at, updated_at::text FROM buddies WHERE owner_id = $1 ORDER BY id',
        [ids.diverB],
      ),
    };
  }

  async function countOf(table: string, ownerColumn: string, ownerId: string): Promise<number> {
    const [row] = await selectRows<{ count: number }>(
      dataSource,
      `SELECT count(*)::int AS count FROM ${table} WHERE ${ownerColumn} = $1`,
      [ownerId],
    );
    return row?.count ?? 0;
  }

  beforeAll(async () => {
    await resetDatabaseBeforeBoot();
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, DiscoveryModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app, { trustProxy: 0 });
    await app.init();
    // The app's own pool, on the `_test` database (`app-environment.ts`), for the SQL checks.
    dataSource = app.get(DataSource);
    await resetDatabase(dataSource);

    const levels = await server().get('/api/certification-levels').expect(200);
    levelId = (levels.body as CertificationLevelListResponse).levels[0]?.id ?? '';

    cookies.a = await register('Alpha', EMAILS.a);
    cookies.b = await register('Bravo', EMAILS.b);
    cookies.c = await register('Charlie', EMAILS.c);
    ids.diverA = (await onboard(cookies.a, 'Anders')).diver.id;
    ids.diverB = (await onboard(cookies.b, 'Brandt')).diver.id;

    const enrolment = await createStaffAccountCommand(
      app.get(AccountProvisioningService),
      ['support', EMAILS.s],
      () => Promise.resolve(STAFF_PASSWORD),
      () => true,
    );
    const totpCode = authenticatorCode(otpauthUriIn(enrolment), new Date());
    const staffLogin = await server()
      .post('/api/admin/auth/login')
      .set('Sec-Fetch-Site', 'same-origin')
      .send({ email: EMAILS.s, password: STAFF_PASSWORD, totpCode })
      .expect(200);
    cookies.s = cookieOf(staffLogin, 'edeep_admin_sid');

    const siteB = siteCreateRequest({ name: B_SITE_NAME });
    await as(cookies.b).post('/api/sites', siteB).expect(201);
    ids.siteB = siteB.id;
    const buddyB: DiveWriteBuddy = {
      id: randomUUID(),
      firstName: 'Bob',
      lastName: B_BUDDY_LAST_NAME,
      levelCode: null,
      isNew: true,
    };
    const diveB = diveWriteRequest({ event: { siteId: siteB.id }, buddies: [buddyB] });
    await as(cookies.b).post('/api/dives', diveB).expect(201);
    ids.diveB = diveB.event.id;
    ids.buddyB = buddyB.id;

    const siteA = siteCreateRequest({ name: 'Alpha own reef' });
    await as(cookies.a).post('/api/sites', siteA).expect(201);
    ids.siteA = siteA.id;
  });

  afterAll(async () => {
    await app?.close();
    restoreEnvironment();
  });

  it('has exactly one entry per route of the inventory', () => {
    const inventory = inventoryRoutes(app);

    expect(Object.keys(MATRIX).sort()).toEqual(inventory.map((route) => route.key));
    for (const route of inventory) {
      expect([route.key, MATRIX[route.key]?.kind === 'public']).toEqual([
        route.key,
        route.isPublic,
      ]);
    }
  });

  describe('without a cookie', () => {
    it.each(routesOf('logbook', 'account', 'admin', 'mobile'))('%s: 401', async (key) => {
      const response = await callRoute(key, undefined).expect(401);

      expect(hasErrorCode(response.body, 'unauthenticated')).toBe(true);
      expect(response.headers['cache-control']).toBe('no-store');
    });
  });

  describe('wrong audience', () => {
    it.each(routesOf('logbook', 'account', 'mobile'))(
      'S (admin cookie) on %s: 401',
      async (key) => {
        await callRoute(key, cookies.s).expect(401);
      },
    );

    it.each(routesOf('mobile'))('A (web cookie) on %s: 401', async (key) => {
      await callRoute(key, cookies.a).expect(401);
    });

    it.each(routesOf('admin'))('A (web cookie) on %s: 401', async (key) => {
      await callRoute(key, cookies.a).expect(401);
      // The web token presented under the admin cookie name is no admin session either.
      await callRoute(key, cookies.a.replace(/^edeep_sid=/, 'edeep_admin_sid=')).expect(401);
    });

    it('S on its own audience: 200', async () => {
      await callRoute('GET /api/admin/me', cookies.s).expect(200);
    });
  });

  describe('every route × every credential (ROUTE_AUDIENCES, D52)', () => {
    let accountD = '';
    let accountS = '';

    beforeAll(async () => {
      // D: a diver of its own, onboarded, so that an accepted credential meets no onboarding 403.
      await onboard(await register('Delta', EMAILS.d), 'Dalton');
      accountD = (await dataSource.manager.findOneByOrFail(Account, { email: EMAILS.d })).id;
      accountS = (await dataSource.manager.findOneByOrFail(Account, { email: EMAILS.s })).id;
    });

    /**
     * A live session token of `accountId` for `audience`, opened directly: a fresh one per
     * request, so that a sign-out of the matrix (`logout-all`, the mobile logout, the public
     * sign-outs with their cookie) never leaves the next request without a session. The sign-in
     * routes themselves are covered by `mobile-auth.db-spec.ts` and the admin/web login specs.
     */
    const tokenOf = async (accountId: string, audience: SessionAudience): Promise<string> =>
      (await app.get(SessionService).create(accountId, audience, { rememberMe: true })).token;

    /**
     * The headers of `kind`. A cookie travels in a same-origin page request (as the browser
     * sends it); a Bearer alone in a native request (neither `Origin` nor `Sec-Fetch-Site`,
     * accepted by the `OriginGuard` when well-formed and without session cookie). The cookie + Bearer
     * pair comes from a same-origin page so that the `OriginGuard` lets it through and the
     * `SessionGuard` is the one refusing it (without that header, it is a 403 on the unsafe
     * methods, `origin.guard.e2e-spec.ts`).
     */
    async function headersOf(kind: CredentialKind): Promise<Record<string, string>> {
      const page = { 'Sec-Fetch-Site': 'same-origin' };
      switch (kind) {
        case 'none':
          return page;
        case 'web cookie':
          return { ...page, Cookie: `edeep_sid=${await tokenOf(accountD, 'web')}` };
        case 'mobile Bearer':
          return { Authorization: `Bearer edm_${await tokenOf(accountD, 'mobile')}` };
        case 'admin cookie':
          return { ...page, Cookie: `edeep_admin_sid=${await tokenOf(accountS, 'admin')}` };
        case 'web cookie + Bearer':
          return {
            ...page,
            Cookie: `edeep_sid=${await tokenOf(accountD, 'web')}`,
            Authorization: `Bearer edm_${await tokenOf(accountD, 'mobile')}`,
          };
        case 'malformed Bearer':
          // A live mobile token without its `edm_` prefix: the strict pattern refuses it, the
          // `SessionGuard` with a 401 on the safe methods, the `OriginGuard` already with a 403 on
          // the unsafe ones (`malformedBearerRefused`).
          return { Authorization: `Bearer ${await tokenOf(accountD, 'mobile')}` };
        case 'staff Bearer':
          // A live staff (admin audience) token presented as a mobile one: no mobile session can
          // belong to a staff account, so this is how one would try.
          return { Authorization: `Bearer edm_${await tokenOf(accountS, 'admin')}` };
      }
    }

    /** `'passes'` (neither 401 nor 403: 2xx or a business 4xx), or the refusal it got. */
    function outcomeOf(response: Response): string {
      if (response.status !== 401 && response.status !== 403) {
        return 'passes';
      }
      const { code } = response.body as { code?: unknown };
      return `${String(response.status)} ${String(code)}`;
    }

    function expectedOutcome(key: string, kind: CredentialKind): string {
      const audiences = routeAudienceOf(key);
      if (kind === 'malformed Bearer' && malformedBearerRefused(key)) {
        return audiences === 'public' ? '403' : '403 forbidden';
      }
      if (audiences === 'public') {
        return String(PUBLIC_STATUSES[key]);
      }
      const audience = AUDIENCE_OF[kind];
      return audience !== undefined && audiences.includes(audience)
        ? 'passes'
        : '401 unauthenticated';
    }

    it.each(CREDENTIALS)('%s: the outcome ROUTE_AUDIENCES gives, on every route', async (kind) => {
      const expected: Record<string, string> = {};
      const actual: Record<string, string> = {};
      for (const key of Object.keys(MATRIX)) {
        const entry = MATRIX[key];
        if (entry === undefined) {
          throw new Error(`No matrix entry for ${key}`);
        }
        const agent = server();
        const response = await agent[SUPERTEST_METHODS[methodOf(key)]](entry.path(ids))
          .set(await headersOf(kind))
          .send({});
        expected[key] = expectedOutcome(key, kind);
        actual[key] =
          routeAudienceOf(key) === 'public' ? String(response.status) : outcomeOf(response);
      }

      // One diff for the whole credential: every route whose outcome differs, under its key.
      expect(actual).toEqual(expected);
    });

    it('covers every route of the matrix with an expected public status or audiences', () => {
      const publicKeys = Object.keys(MATRIX).filter((key) => routeAudienceOf(key) === 'public');

      expect(publicKeys.sort()).toEqual(Object.keys(PUBLIC_STATUSES).sort());
    });
  });

  describe('A on the resources of B', () => {
    let initialB: unknown;

    beforeAll(async () => {
      initialB = await stateOfB();
    });

    afterEach(async () => {
      expect(await stateOfB()).toEqual(initialB);
    });

    it.each([
      ['dives', () => ids.diveB],
      ['sites', () => ids.siteB],
    ])('GET /api/%s/:idB: the same generic 404 as an unknown id', async (resource, idB) => {
      const foreign = await as(cookies.a).get(`/api/${resource}/${idB()}`).expect(404);
      const unknown = await as(cookies.a).get(`/api/${resource}/${randomUUID()}`).expect(404);

      expect(foreign.body).toStrictEqual(unknown.body);
    });

    it('PUT /api/dives/:idB: 404', async () => {
      const body = diveWriteRequest({ event: { id: ids.diveB, siteId: ids.siteA } });

      await as(cookies.a).put(`/api/dives/${ids.diveB}`, body).expect(404);
    });

    it('PUT /api/sites/:idB: 404', async () => {
      const { createdVia: _origin, ...replacement } = siteCreateRequest({ id: ids.siteB });

      await as(cookies.a).put(`/api/sites/${ids.siteB}`, replacement).expect(404);
    });

    it('DELETE /api/sites/:idB: 404', async () => {
      await as(cookies.a).delete(`/api/sites/${ids.siteB}`).expect(404);
    });

    it('POST /api/sites/:idB/merge: 404', async () => {
      await as(cookies.a)
        .post(`/api/sites/${ids.siteB}/merge`, { targetId: ids.siteA })
        .expect(404);
    });

    it('POST /api/sites/:idA/merge into B’s site: 422 invalid-reference', async () => {
      const response = await as(cookies.a)
        .post(`/api/sites/${ids.siteA}/merge`, { targetId: ids.siteB })
        .expect(422);

      expect(hasErrorCode(response.body, 'invalid-reference')).toBe(true);
    });

    it.each([
      ['the site of B', () => diveWriteRequest({ event: { siteId: ids.siteB } })],
      [
        'a buddy of B',
        () =>
          diveWriteRequest({
            event: { siteId: ids.siteA },
            buddies: [
              {
                id: ids.buddyB,
                firstName: 'Bob',
                lastName: B_BUDDY_LAST_NAME,
                levelCode: null,
                isNew: false,
              },
            ],
          }),
      ],
    ])(
      'POST /api/dives referencing %s: 422 invalid-reference, nothing written',
      async (_case, body) => {
        const response = await as(cookies.a).post('/api/dives', body()).expect(422);

        expect(hasErrorCode(response.body, 'invalid-reference')).toBe(true);
        expect(await countOf('dive_events', 'creator_id', ids.diverA)).toBe(0);
      },
    );

    it('POST /api/dives under the id of B’s dive: 409 identifier-conflict', async () => {
      const body = diveWriteRequest({ event: { id: ids.diveB, siteId: ids.siteA } });

      const response = await as(cookies.a).post('/api/dives', body).expect(409);

      expect(hasErrorCode(response.body, 'identifier-conflict')).toBe(true);
    });

    it('POST /api/sites under the id of B’s site: 409 identifier-conflict', async () => {
      const response = await as(cookies.a)
        .post('/api/sites', siteCreateRequest({ id: ids.siteB }))
        .expect(409);

      expect(hasErrorCode(response.body, 'identifier-conflict')).toBe(true);
    });

    it.each(['/api/dives', '/api/sites', '/api/dashboard', '/api/buddies'])(
      'GET %s: nothing of B (ids, names, counts)',
      async (path) => {
        const response = await as(cookies.a).get(path).expect(200);

        for (const marker of [ids.diveB, ids.siteB, ids.buddyB, ids.diverB, B_SITE_NAME]) {
          expect(response.text).not.toContain(marker);
        }
        expect(response.text).not.toContain(B_BUDDY_LAST_NAME);
      },
    );

    it('GET /api/buddies: A’s own contacts only (none), no-store; B sees its own', async () => {
      const response = await as(cookies.a).get('/api/buddies').expect(200);
      const own = await as(cookies.b).get('/api/buddies').expect(200);

      expect(response.body).toStrictEqual({ buddies: [] });
      expect(response.headers['cache-control']).toBe('no-store');
      expect(own.body).toStrictEqual({
        buddies: [
          {
            id: ids.buddyB,
            firstName: 'Bob',
            lastName: B_BUDDY_LAST_NAME,
            linkedDiverId: null,
            diveCount: 1,
          },
        ],
      });
    });

    it('GET /api/notifications/count: A’s own counters only, no-store', async () => {
      const response = await as(cookies.a).get('/api/notifications/count').expect(200);

      expect(response.body).toStrictEqual({ proposals: 0, connectionRequests: 0 });
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('connections: B’s contact cannot be linked, nor B asked while not discoverable: the same 404 as an unknown id', async () => {
      await as(cookies.a).put(`/api/buddies/${ids.buddyB}/link`, { diverId: null }).expect(404);
      const foreign = await as(cookies.a)
        .post('/api/connections/requests', { diverId: ids.diverB })
        .expect(404);
      const unknown = await as(cookies.a)
        .post('/api/connections/requests', { diverId: randomUUID() })
        .expect(404);

      expect(foreign.body).toStrictEqual(unknown.body);
    });

    it('a connection with B opens nothing of B’s dive log (RG-10)', async () => {
      const invite = await as(cookies.b).get('/api/me/invite-code').expect(200);
      const token = (invite.body as InviteCodeResponse).url.split('/invite/')[1] ?? '';

      await as(cookies.a).post(`/api/invites/${token}/accept`).expect(200);

      await as(cookies.a).get(`/api/dives/${ids.diveB}`).expect(404);
      for (const path of ['/api/dives', '/api/sites', '/api/dashboard', '/api/buddies']) {
        const response = await as(cookies.a).get(path).expect(200);
        for (const marker of [ids.diveB, ids.siteB, ids.buddyB, B_SITE_NAME, B_BUDDY_LAST_NAME]) {
          expect(response.text).not.toContain(marker);
        }
      }
      const connections = await as(cookies.a).get('/api/connections').expect(200);
      expect(connections.text).not.toContain(B_BUDDY_LAST_NAME);
      await as(cookies.a).delete(`/api/connections/${ids.diverB}`).expect(204);
    });

    it('GET /api/sites of A lists its own site only', async () => {
      const response = await as(cookies.a).get('/api/sites').expect(200);

      expect((response.body as { sites: SiteResponse[] }).sites.map((site) => site.id)).toEqual([
        ids.siteA,
      ]);
    });

    it('GET /api/sync/pull (mobile): nothing of B, B’s cursor replayed by A included', async () => {
      const sessions = app.get(SessionService);
      const accountOf = async (email: string) =>
        (await dataSource.manager.findOneByOrFail(Account, { email })).id;
      const bearerOf = async (email: string) =>
        `Bearer edm_${(await sessions.create(await accountOf(email), 'mobile', { rememberMe: true })).token}`;
      const pullAs = async (bearer: string, cursor?: string) => {
        const query = cursor === undefined ? '?v=1' : `?v=1&cursor=${cursor}`;
        return server().get(`/api/sync/pull${query}`).set('Authorization', bearer).expect(200);
      };
      const markersOfB = [ids.diveB, ids.siteB, ids.buddyB, ids.diverB, B_SITE_NAME];

      const own = await pullAs(await bearerOf(EMAILS.b));
      // Control: B's pull serves B's rows.
      for (const marker of [ids.diveB, ids.siteB, ids.buddyB, B_SITE_NAME, B_BUDDY_LAST_NAME]) {
        expect(own.text).toContain(marker);
      }
      const cursorOfB = (own.body as SyncPullResponse).nextCursor;

      const bearerA = await bearerOf(EMAILS.a);
      for (const response of [await pullAs(bearerA), await pullAs(bearerA, cursorOfB)]) {
        for (const marker of [...markersOfB, B_BUDDY_LAST_NAME]) {
          expect(response.text).not.toContain(marker);
        }
      }
      expect((await pullAs(bearerA)).body as SyncPullResponse).toMatchObject({
        sites: [expect.objectContaining({ id: ids.siteA }) as unknown],
      });
    });

    // Last of this block: A's own dive, deleted here, would count in the checks above.
    it('DELETE /api/dives/:id: A deletes its own dive (204, again 204); B’s dive: the same 404 as an unknown id, B intact', async () => {
      const own = diveWriteRequest({ event: { siteId: ids.siteA } });
      await as(cookies.a).post('/api/dives', own).expect(201);

      await as(cookies.a).delete(`/api/dives/${own.event.id}`).expect(204);
      await as(cookies.a).delete(`/api/dives/${own.event.id}`).expect(204);
      await as(cookies.a).get(`/api/dives/${own.event.id}`).expect(404);

      const foreign = await as(cookies.a).delete(`/api/dives/${ids.diveB}`).expect(404);
      const unknown = await as(cookies.a).delete(`/api/dives/${randomUUID()}`).expect(404);
      expect(foreign.body).toStrictEqual(unknown.body);
      // B's dive is still live (and `afterEach` checks B is untouched).
      await as(cookies.b).get(`/api/dives/${ids.diveB}`).expect(200);
    });
  });

  describe('C, signed up without /welcome', () => {
    it.each(routesOf('logbook'))('%s: 403 onboarding-required', async (key) => {
      const response = await callRoute(key, cookies.c).expect(403);

      expect(hasErrorCode(response.body, 'onboarding-required')).toBe(true);
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('reaches every account route (none answers 401 nor 403)', async () => {
      const statuses: Record<string, number> = {};
      for (const [key] of routesOf('account')) {
        statuses[key] = (await callRoute(key, cookies.c)).status;
      }

      expect(statuses).toEqual({
        'GET /api/me': 200,
        // Empty bodies: the DTO answers, past the guard.
        'POST /api/me/onboarding': 400,
        'POST /api/me/consents': 400,
        'PUT /api/me/password': 400,
        'DELETE /api/me': 400,
        'POST /api/auth/logout-all': 204,
      });
      // `logout-all` ended the session.
      await callRoute('GET /api/me', cookies.c).expect(401);
    });

    it('signs in again, completes /welcome (200), then reaches the dive log', async () => {
      const login = await server()
        .post('/api/auth/login')
        .set('Sec-Fetch-Site', 'same-origin')
        .send({ email: EMAILS.c, password: PASSWORD, rememberMe: true })
        .expect(200);
      cookies.c = cookieOf(login, 'edeep_sid');

      await onboard(cookies.c, 'Chen');

      await as(cookies.c).get('/api/dashboard').expect(200);
      await as(cookies.c).get('/api/dives').expect(200);
    });
  });

  describe('A without a consent at the current policy version', () => {
    beforeAll(async () => {
      // An older version, granted before the current one (its text changed since).
      await dataSource.query(
        'UPDATE consents SET withdrawn_at = now() WHERE diver_id = $1 AND withdrawn_at IS NULL',
        [ids.diverA],
      );
      await dataSource.query(
        `INSERT INTO consents (diver_id, purpose, policy_version) VALUES ($1, 'health_data_processing', '2025-01')`,
        [ids.diverA],
      );
    });

    it.each(routesOf('logbook'))('%s: 403 consent-required', async (key) => {
      const response = await callRoute(key, cookies.a).expect(403);

      expect(hasErrorCode(response.body, 'consent-required')).toBe(true);
    });

    it('re-consents through /me/consents (201), then reaches the dive log again', async () => {
      await as(cookies.a)
        .post('/api/me/consents', { purpose: 'health_data_processing', policyVersion: '2026-11' })
        .expect(201);

      await as(cookies.a).get('/api/dashboard').expect(200);
    });
  });

  describe('rate limit of the routes that look a diver up (D77)', () => {
    it('B: 10 searches, then 429 too-many-attempts with Retry-After', async () => {
      for (let attempt = 0; attempt < 10; attempt += 1) {
        await as(cookies.b).get('/api/divers/search?handle=nobody').expect(200);
      }

      const refused = await as(cookies.b).get('/api/divers/search?handle=nobody').expect(429);

      expect(hasErrorCode(refused.body, 'too-many-attempts')).toBe(true);
      expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
      // The invitation routes share the same bucket.
      await as(cookies.b).get(`/api/invites/${UNKNOWN_TOKEN}`).expect(429);
    });
  });

  describe('A deletes its account', () => {
    it('B is intact, the sessions of A are gone', async () => {
      const before = await stateOfB();

      await as(cookies.a).delete('/api/me', { password: PASSWORD }).expect(204);

      expect(await stateOfB()).toEqual(before);
      expect(await countOf('dive_sites', 'owner_id', ids.diverB)).toBe(1);
      expect(await countOf('dive_events', 'creator_id', ids.diverB)).toBe(1);
      await as(cookies.a).get('/api/me').expect(401);
      await as(cookies.a).get('/api/dashboard').expect(401);
    });
  });
});
