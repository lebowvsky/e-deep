import type {
  ApiDomainErrorResponse,
  ApiValidationErrorResponse,
  SyncPushResponse,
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

// `POST /api/sync/push` through the real pipeline and global guards, on a fake push service (no
// database): the mobile audience only, `no-store`, the rate limit per session (before the version
// and the envelope), the body limits, and the shapes of the 400 / 409 answers. The records
// themselves are covered by `test/db/sync-push.db-spec.ts`.

const BEARER = `Bearer edm_${TOKEN}`;
const MOBILE_SESSION: ResolvedSession = { ...DIVER_SESSION, audience: 'mobile' };
const OTHER_MOBILE_SESSION: ResolvedSession = {
  ...MOBILE_SESSION,
  sessionId: '01900000-0000-7000-8000-0000000000e2',
};
/** Planted in refused bodies: no error body may echo it (D-26). */
const MARKER = 'zq-echo-marker';
const LAST_PULLED_AT = '2026-12-18T09:00:00.000001Z';
const DIVE_ID = '01900000-0000-7000-8000-0000000000b1';
/** `100kb` as body-parser reads it (`bytes`: 1 kb = 1 024 bytes). */
const LIMIT_BYTES = 100 * 1_024;

const DELETION = { kind: 'dive-delete', id: DIVE_ID, baseUpdatedAt: LAST_PULLED_AT };

const RESPONSE: SyncPushResponse = {
  results: [{ status: 'applied', id: DIVE_ID, updatedAt: '2026-12-18T10:00:00.123456Z' }],
  serverTime: '2026-12-18T10:00:00.123457Z',
};

const UNAUTHENTICATED: ApiDomainErrorResponse = { statusCode: 401, code: 'unauthenticated' };

const pushService = { push: jest.fn() };
/** Monotonic milliseconds of the throttle: moved an hour ahead before each test (full buckets). */
let nowMs = 0;

function envelope(values: Record<string, unknown> = {}): Record<string, unknown> {
  return { protocolVersion: 1, lastPulledAt: LAST_PULLED_AT, changes: [DELETION], ...values };
}

/** A push body of exactly `size` bytes: a dive-delete whose id is padded (refused later, if read). */
function bodyOf(size: number): string {
  const skeleton = JSON.stringify(envelope({ changes: [{ ...DELETION, id: '' }] }));
  const padded = JSON.stringify(
    envelope({
      changes: [
        { ...DELETION, id: `${MARKER}${'x'.repeat(size - skeleton.length - MARKER.length)}` },
      ],
    }),
  );
  expect(Buffer.byteLength(padded)).toBe(size);
  return padded;
}

describe('POST /api/sync/push (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [SyncController],
      providers: [
        ...accessControlProviders(),
        // The pull shares the controller; its own e2e covers it.
        { provide: SyncPullService, useValue: { pull: jest.fn() } },
        { provide: SyncPushService, useValue: pushService },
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
    pushService.push.mockResolvedValue(RESPONSE);
    signInMobile();
  });

  /** A Bearer resolving to a live mobile session; anything else to none. */
  function signInMobile(session: ResolvedSession = MOBILE_SESSION): void {
    sessionFakes.resolve.mockImplementation((token: string, audience: string) =>
      Promise.resolve(token === TOKEN && audience === 'mobile' ? session : null),
    );
  }

  /** A native client: neither `Origin` nor `Sec-Fetch-Site`, like the app's HTTP stack. */
  const native = () => request(app.getHttpServer()).post('/api/sync/push');
  const push = (body: object | string = envelope()) =>
    native().set('Authorization', BEARER).set('Content-Type', 'application/json').send(body);

  it('is a mobile-only route of ROUTE_AUDIENCES', () => {
    expect(ROUTE_AUDIENCES['POST /api/sync/push']).toEqual(['mobile']);
  });

  describe('audiences', () => {
    it('mobile Bearer: 200 (not 201), the results of the session’s diver, no-store, no cookie', async () => {
      const response = await push().expect(200);

      expect(response.body).toStrictEqual(RESPONSE);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['set-cookie']).toBeUndefined();
      // The owner comes from the session, never from the body.
      expect(pushService.push).toHaveBeenCalledWith(DIVER_ID, {
        lastPulledAt: LAST_PULLED_AT,
        changes: [{ kind: 'dive-delete', fields: { id: DIVE_ID, baseUpdatedAt: LAST_PULLED_AT } }],
      });
    });

    it.each<[string, Record<string, string>]>([
      ['a web cookie', { Cookie: WEB_COOKIE, 'Sec-Fetch-Site': 'same-origin' }],
      [
        'a web cookie + a mobile Bearer',
        { Cookie: WEB_COOKIE, Authorization: BEARER, 'Sec-Fetch-Site': 'same-origin' },
      ],
      ['an admin cookie', { Cookie: `edeep_admin_sid=${TOKEN}`, 'Sec-Fetch-Site': 'same-origin' }],
    ])('%s: 401, no-store, nothing pushed', async (_case, headers) => {
      // Whatever audience the token is looked up for, it resolves to a live session of it.
      sessionFakes.resolve.mockImplementation((_token: string, audience: 'web' | 'mobile') =>
        Promise.resolve({ ...DIVER_SESSION, audience }),
      );

      const response = await native().set(headers).send(envelope()).expect(401);

      expect(response.body).toStrictEqual(UNAUTHENTICATED);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(pushService.push).not.toHaveBeenCalled();
    });

    it.each<[string, Record<string, string>]>([
      ['no credential', {}],
      ['a malformed Bearer', { Authorization: `Bearer ${TOKEN}` }],
    ])(
      '%s from a native client: 403 before any session is read (OriginGuard, D52)',
      async (_case, headers) => {
        const response = await native().set(headers).send(envelope()).expect(403);

        expect(response.headers['cache-control']).toBe('no-store');
        expect(sessionFakes.resolve).not.toHaveBeenCalled();
        expect(pushService.push).not.toHaveBeenCalled();
      },
    );

    it('a mobile Bearer of a revoked session: 401', async () => {
      sessionFakes.resolve.mockResolvedValue(null);

      await push().expect(401);
      expect(pushService.push).not.toHaveBeenCalled();
    });
  });

  describe('body', () => {
    it('25 changes: passed to the service; 26: 400 too-many, nothing pushed', async () => {
      await push(envelope({ changes: Array.from({ length: 25 }, () => DELETION) })).expect(200);
      expect(pushService.push).toHaveBeenCalledTimes(1);

      const response = await push(
        envelope({ changes: Array.from({ length: 26 }, () => DELETION) }),
      ).expect(400);

      const expected: ApiValidationErrorResponse = {
        statusCode: 400,
        code: 'validation-failed',
        fieldErrors: { changes: ['too-many'] },
      };
      expect(response.body).toStrictEqual(expected);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(pushService.push).toHaveBeenCalledTimes(1);
    });

    it('over 100 kB: 413 payload-too-large, generic and no-store, nothing pushed', async () => {
      const response = await push(bodyOf(LIMIT_BYTES + 1)).expect(413);

      expect(response.body).toStrictEqual({ statusCode: 413, code: 'payload-too-large' });
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.text).not.toContain(MARKER);
      expect(pushService.push).not.toHaveBeenCalled();
    });

    it('just under 100 kB: parsed, then read (not a 413)', async () => {
      await push(bodyOf(LIMIT_BYTES - 1)).expect(200);

      expect(pushService.push).toHaveBeenCalledTimes(1);
    });

    it('not JSON: 415 unsupported-media-type, no-store, nothing pushed', async () => {
      const response = await native()
        .set('Authorization', BEARER)
        .set('Content-Type', 'text/plain')
        .send(JSON.stringify(envelope()))
        .expect(415);

      expect(response.body).toStrictEqual({ statusCode: 415, code: 'unsupported-media-type' });
      expect(response.headers['cache-control']).toBe('no-store');
      expect(pushService.push).not.toHaveBeenCalled();
    });

    it('malformed JSON: 400 _body malformed, echoing nothing', async () => {
      const response = await push(`{"protocolVersion":1,"${MARKER}`).expect(400);

      expect(response.body).toStrictEqual({
        statusCode: 400,
        code: 'validation-failed',
        fieldErrors: { _body: ['malformed'] },
      });
      expect(response.text).not.toContain(MARKER);
      expect(pushService.push).not.toHaveBeenCalled();
    });

    it('400 with every envelope error at once, echoing nothing', async () => {
      const response = await push({
        protocolVersion: '1',
        lastPulledAt: MARKER,
        changes: [{ kind: MARKER }],
        [MARKER]: MARKER,
      }).expect(400);

      expect(response.body).toStrictEqual({
        statusCode: 400,
        code: 'validation-failed',
        fieldErrors: {
          protocolVersion: ['type'],
          lastPulledAt: ['sync-instant'],
          'changes.0.kind': ['in'],
          _unknown: ['unknown'],
        },
      });
      expect(response.text).not.toContain(MARKER);
      expect(pushService.push).not.toHaveBeenCalled();
    });

    it.each([0, -1, 2])(
      'protocolVersion %s: 409 client-outdated, before any 400',
      async (protocolVersion) => {
        const response = await push({
          protocolVersion,
          lastPulledAt: MARKER,
          changes: Array.from({ length: 26 }, () => ({ kind: MARKER })),
          [MARKER]: 1,
        }).expect(409);

        const expected: ApiDomainErrorResponse = { statusCode: 409, code: 'client-outdated' };
        expect(response.body).toStrictEqual(expected);
        expect(response.headers['cache-control']).toBe('no-store');
        expect(response.text).not.toContain(MARKER);
        expect(pushService.push).not.toHaveBeenCalled();
      },
    );

    it('nested deeper than the bound: 400 _body too-deep (not a 500), nothing pushed', async () => {
      // An unknown property nested 20 000 levels deep, well within the 100 kB of the body.
      const depth = 20_000;
      const body = JSON.stringify(envelope()).replace(
        '"changes":[',
        `"${MARKER}":${'['.repeat(depth)}${']'.repeat(depth)},"changes":[`,
      );
      expect(Buffer.byteLength(body)).toBeLessThan(LIMIT_BYTES);

      const response = await push(body).expect(400);

      expect(response.body).toStrictEqual({
        statusCode: 400,
        code: 'validation-failed',
        fieldErrors: { _body: ['too-deep'] },
      });
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.text).not.toContain(MARKER);
      expect(pushService.push).not.toHaveBeenCalled();
    });

    it('409 full-sync-required from the service', async () => {
      pushService.push.mockRejectedValue(new FullSyncRequiredError());

      const response = await push().expect(409);

      expect(response.body).toStrictEqual({ statusCode: 409, code: 'full-sync-required' });
      expect(response.headers['cache-control']).toBe('no-store');
    });
  });

  describe('rate limit per session (D54)', () => {
    it('10 batches in a burst, then 429 too-many-attempts with Retry-After, no-store', async () => {
      for (let batch = 0; batch < 10; batch += 1) {
        await push().expect(200);
      }

      const response = await push().expect(429);

      expect(response.body).toStrictEqual({ statusCode: 429, code: 'too-many-attempts' });
      expect(response.headers['retry-after']).toBe('6');
      expect(response.headers['cache-control']).toBe('no-store');
      expect(pushService.push).toHaveBeenCalledTimes(10);
    });

    it('counts refused batches too: the rate limit comes before the version and the envelope', async () => {
      for (let batch = 0; batch < 5; batch += 1) {
        await push(envelope({ protocolVersion: 2 })).expect(409);
        await push(envelope({ changes: [] })).expect(400);
      }

      await push().expect(429);
      await push(envelope({ protocolVersion: 2 })).expect(429);
      await push(envelope({ changes: [] })).expect(429);
      expect(pushService.push).not.toHaveBeenCalled();
    });

    it('another session of the same diver has its own bucket', async () => {
      for (let batch = 0; batch < 10; batch += 1) {
        await push().expect(200);
      }
      await push().expect(429);

      signInMobile(OTHER_MOBILE_SESSION);
      await push().expect(200);
    });

    it('refills one batch every 6 seconds', async () => {
      for (let batch = 0; batch < 10; batch += 1) {
        await push().expect(200);
      }
      await push().expect(429);

      nowMs += 5_999;
      await push().expect(429);
      nowMs += 1;
      await push().expect(200);
      await push().expect(429);
    });

    it('is independent of the pull’s bucket', async () => {
      const pull = () => request(app.getHttpServer()).get('/api/sync/pull?v=2');
      for (let page = 0; page < 60; page += 1) {
        await pull().set('Authorization', BEARER).expect(409);
      }
      await pull().set('Authorization', BEARER).expect(429);

      await push().expect(200);
    });
  });

  describe('one push in flight per diver (D54)', () => {
    /** Makes the next push of the fake service run until the returned function is called. */
    function holdNextPush(): () => void {
      let finish: () => void = () => undefined;
      pushService.push.mockImplementationOnce(
        () =>
          new Promise<SyncPushResponse>((resolve) => {
            finish = () => resolve(RESPONSE);
          }),
      );
      return () => finish();
    }

    /** Sends a push and waits until the fake service has received it. */
    async function startHeldPush(): Promise<{
      finish: () => void;
      done: Promise<request.Response>;
    }> {
      const finish = holdNextPush();
      const calls = pushService.push.mock.calls.length;
      const done = push().then((response) => response);
      while (pushService.push.mock.calls.length === calls) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      return { finish, done };
    }

    it('a second push of the diver while one runs: 429, Retry-After 1, no-store; then 200', async () => {
      const first = await startHeldPush();

      // The concurrent push is refused before its body is read: even a malformed one is a 429.
      const concurrent = await push().expect(429);
      await push(envelope({ protocolVersion: 2 })).expect(429);

      expect(concurrent.body).toStrictEqual({ statusCode: 429, code: 'too-many-attempts' });
      expect(concurrent.headers['retry-after']).toBe('1');
      expect(concurrent.headers['cache-control']).toBe('no-store');
      expect(pushService.push).toHaveBeenCalledTimes(1);

      first.finish();
      expect((await first.done).status).toBe(200);
      await push().expect(200);
      expect(pushService.push).toHaveBeenCalledTimes(2);
    });

    it('another session of the same diver is refused too', async () => {
      const first = await startHeldPush();

      signInMobile(OTHER_MOBILE_SESSION);
      await push().expect(429);

      first.finish();
      await first.done;
      await push().expect(200);
    });

    it('released after an error of the service (500, 409)', async () => {
      pushService.push.mockRejectedValueOnce(new Error('boom'));
      await push().expect(500);
      pushService.push.mockRejectedValueOnce(new FullSyncRequiredError());
      await push().expect(409);

      await push().expect(200);
    });

    it('released after a refused envelope (400, 409 client-outdated)', async () => {
      await push(envelope({ changes: [] })).expect(400);
      await push(envelope({ protocolVersion: 2 })).expect(409);

      await push().expect(200);
    });
  });
});
