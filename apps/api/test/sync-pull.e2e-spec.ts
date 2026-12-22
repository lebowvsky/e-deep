import type {
  ApiDomainErrorResponse,
  ApiValidationErrorResponse,
  SyncPullResponse,
} from '@e-deep/shared';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { FullSyncRequiredError } from '../src/common/errors/domain-errors';
import { configureApp } from '../src/configure-app';
import type { ResolvedSession } from '../src/modules/auth/session.service';
import { SyncPullService } from '../src/modules/sync/sync-pull.service';
import { SyncPushGate } from '../src/modules/sync/sync-push-gate';
import { SyncPushService } from '../src/modules/sync/sync-push.service';
import { SyncThrottle } from '../src/modules/sync/sync-throttle';
import { SyncController } from '../src/modules/sync/sync.controller';
import {
  DIVER_ID,
  DIVER_SESSION,
  TOKEN,
  WEB_COOKIE,
  accessControlProviders,
  resetAccessControlFakes,
  sessionFakes,
} from './support/access-control';
import { ROUTE_AUDIENCES } from './support/route-audiences';

// `GET /api/sync/pull` through the real pipeline and global guards, on a fake pull service (no
// database): the mobile audience only, `no-store`, the rate limit per session, and the shapes of
// the 400 / 409 answers. The pages themselves are covered by `test/db/sync-pull.db-spec.ts`.

const BEARER = `Bearer edm_${TOKEN}`;
const MOBILE_SESSION: ResolvedSession = { ...DIVER_SESSION, audience: 'mobile' };
const OTHER_MOBILE_SESSION: ResolvedSession = {
  ...MOBILE_SESSION,
  sessionId: '01900000-0000-7000-8000-0000000000e2',
};
/** Planted in refused queries: no error body may echo it (D-26). */
const MARKER = 'zq-echo-marker';

const PAGE: SyncPullResponse = {
  sites: [],
  buddies: [],
  events: [],
  participations: [],
  levels: null,
  nextCursor: 'eyJ2IjoxfQ',
  hasMore: false,
  serverTime: '2026-12-18T10:00:00.123456Z',
};

const UNAUTHENTICATED: ApiDomainErrorResponse = { statusCode: 401, code: 'unauthenticated' };

const pullService = { pull: jest.fn() };
/** Monotonic milliseconds of the throttle: moved an hour ahead before each test (full buckets). */
let nowMs = 0;

describe('GET /api/sync/pull (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [SyncController],
      providers: [
        ...accessControlProviders(),
        { provide: SyncPullService, useValue: pullService },
        // The push shares the controller; its own e2e covers it.
        { provide: SyncPushService, useValue: { push: jest.fn() } },
        { provide: SyncThrottle, useValue: new SyncThrottle({ clock: { nowMs: () => nowMs } }) },
        SyncPushGate,
      ],
    }).compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app, { trustProxy: 0 });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    resetAccessControlFakes();
    nowMs += 3_600_000;
    pullService.pull.mockResolvedValue(PAGE);
    signInMobile();
  });

  /** A Bearer resolving to a live mobile session; anything else to none. */
  function signInMobile(session: ResolvedSession = MOBILE_SESSION): void {
    sessionFakes.resolve.mockImplementation((token: string, audience: string) =>
      Promise.resolve(token === TOKEN && audience === 'mobile' ? session : null),
    );
  }

  /** A native client: neither `Origin` nor `Sec-Fetch-Site`, like the app's HTTP stack. */
  const native = (path: string) => request(app.getHttpServer()).get(path);
  const pull = (query: string) => native(`/api/sync/pull${query}`).set('Authorization', BEARER);

  it('is a mobile-only route of ROUTE_AUDIENCES', () => {
    expect(ROUTE_AUDIENCES['GET /api/sync/pull']).toEqual(['mobile']);
  });

  describe('audiences', () => {
    it('mobile Bearer: 200, the page of the session’s diver, no-store, no cookie', async () => {
      const response = await pull('?v=1').expect(200);

      expect(response.body).toStrictEqual(PAGE);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['set-cookie']).toBeUndefined();
      // The owner comes from the session, never from the request.
      expect(pullService.pull).toHaveBeenCalledWith(DIVER_ID, null, 500);
    });

    it.each<[string, Record<string, string>]>([
      ['no credential', {}],
      ['a web cookie', { Cookie: WEB_COOKIE, 'Sec-Fetch-Site': 'same-origin' }],
      [
        'a web cookie + a mobile Bearer',
        { Cookie: WEB_COOKIE, Authorization: BEARER, 'Sec-Fetch-Site': 'same-origin' },
      ],
      ['a malformed Bearer', { Authorization: `Bearer ${TOKEN}` }],
      ['an admin cookie', { Cookie: `edeep_admin_sid=${TOKEN}`, 'Sec-Fetch-Site': 'same-origin' }],
    ])('%s: 401, no-store, nothing read', async (_case, headers) => {
      // Whatever audience the token is looked up for, it resolves to a live session of it.
      sessionFakes.resolve.mockImplementation((_token: string, audience: 'web' | 'mobile') =>
        Promise.resolve({ ...DIVER_SESSION, audience }),
      );

      const response = await native('/api/sync/pull?v=1').set(headers).expect(401);

      expect(response.body).toStrictEqual(UNAUTHENTICATED);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(pullService.pull).not.toHaveBeenCalled();
    });

    it('a mobile Bearer of a revoked session: 401', async () => {
      sessionFakes.resolve.mockResolvedValue(null);

      await pull('?v=1').expect(401);
      expect(pullService.pull).not.toHaveBeenCalled();
    });
  });

  describe('rate limit per session (D54)', () => {
    it('60 pages in a burst, then 429 too-many-attempts with Retry-After, no-store', async () => {
      for (let page = 0; page < 60; page += 1) {
        await pull('?v=1').expect(200);
      }

      const response = await pull('?v=1').expect(429);

      expect(response.body).toStrictEqual({ statusCode: 429, code: 'too-many-attempts' });
      expect(response.headers['retry-after']).toBe('1');
      expect(response.headers['cache-control']).toBe('no-store');
      expect(pullService.pull).toHaveBeenCalledTimes(60);
    });

    it('counts refused queries too (the rate limit comes first)', async () => {
      for (let page = 0; page < 60; page += 1) {
        await pull('?v=2').expect(409);
      }

      await pull('?v=1').expect(429);
      // Even the version check comes after it.
      await pull('?v=2').expect(429);
    });

    it('another session of the same diver has its own bucket', async () => {
      for (let page = 0; page < 60; page += 1) {
        await pull('?v=1').expect(200);
      }
      await pull('?v=1').expect(429);

      signInMobile(OTHER_MOBILE_SESSION);
      await pull('?v=1').expect(200);
    });

    it('refills one page per second', async () => {
      for (let page = 0; page < 60; page += 1) {
        await pull('?v=1').expect(200);
      }
      await pull('?v=1').expect(429);

      nowMs += 1_000;
      await pull('?v=1').expect(200);
      await pull('?v=1').expect(429);
    });
  });

  describe('query', () => {
    it('passes the decoded cursor and the limit to the service', async () => {
      await pull('?v=1&limit=1000').expect(200);

      expect(pullService.pull).toHaveBeenCalledWith(DIVER_ID, null, 1000);
    });

    it('400 validation-failed, v required, no-store', async () => {
      const response = await pull('').expect(400);

      const expected: ApiValidationErrorResponse = {
        statusCode: 400,
        code: 'validation-failed',
        fieldErrors: { v: ['required'] },
      };
      expect(response.body).toStrictEqual(expected);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(pullService.pull).not.toHaveBeenCalled();
    });

    it('400 with every error at once, echoing nothing', async () => {
      const response = await pull(
        `?v=1&v=1&cursor=${MARKER}&limit=1001&${MARKER}=${MARKER}`,
      ).expect(400);

      expect(response.body).toStrictEqual({
        statusCode: 400,
        code: 'validation-failed',
        fieldErrors: {
          v: ['type'],
          cursor: ['malformed'],
          limit: ['max'],
          _unknown: ['unknown'],
        },
      });
      expect(response.text).not.toContain(MARKER);
    });

    it.each(['0', '-1', '2', '99999999999999999999'])(
      'v=%s: 409 client-outdated, before any other error',
      async (v) => {
        const response = await pull(`?v=${v}&cursor=bad&limit=0&${MARKER}=1`).expect(409);

        const expected: ApiDomainErrorResponse = { statusCode: 409, code: 'client-outdated' };
        expect(response.body).toStrictEqual(expected);
        expect(response.headers['cache-control']).toBe('no-store');
        expect(response.text).not.toContain(MARKER);
        expect(pullService.pull).not.toHaveBeenCalled();
      },
    );

    it('409 full-sync-required from the service', async () => {
      pullService.pull.mockRejectedValue(new FullSyncRequiredError());

      const response = await pull('?v=1').expect(409);

      expect(response.body).toStrictEqual({ statusCode: 409, code: 'full-sync-required' });
      expect(response.headers['cache-control']).toBe('no-store');
    });
  });
});
