import type { LocalStore } from '@e-deep/client/sync';
import { createMemoryLocalStore, syncEvent, syncPage, T1, T3 } from '@e-deep/client/testing';

import type { CheckedSession } from '@/features/auth/session/sessionService';
import {
  API_BASE_URL,
  authorizationOf,
  jsonResponse,
  meResponse,
  restoreApiBaseUrl,
  setApiBaseUrl,
  TOKEN,
} from '@/features/auth/testing/sessionFixtures';
import { migrateDatabase } from '@/shared/lib/db/migrations';
import { endTransactions } from '@/shared/lib/db/transaction';
import { createDownloadMark } from '@/shared/lib/localStore/downloadMark';
import { createSqliteLocalStore } from '@/shared/lib/localStore/sqliteLocalStore';
import { openNodeConnection } from '@/shared/lib/localStore/testing/nodeConnection';
import { readToken } from '@/shared/lib/secureStore/secureStore';

import { createSyncController, type SyncSession } from './syncController';

jest.mock('@/shared/config/variant', () => ({ appVariant: () => 'production' }));
jest.mock('@/shared/lib/secureStore/secureStore', () => ({ readToken: jest.fn() }));
// The session service it is typed by reaches the native modules.
jest.mock('@/features/auth/session/SessionProvider', () => ({}));

const verified: CheckedSession = { status: 'verified', me: meResponse() };
const PULLED = { cursor: 'retained', lastPulledAt: T1 };

let fetchSpy: jest.SpiedFunction<typeof fetch>;

/** Answers the pulls in order; a missing one fails like a network error. */
function answerPulls(...answers: (() => Response)[]): void {
  fetchSpy.mockImplementation(() => {
    const next = answers.shift();
    return next === undefined
      ? Promise.reject(new TypeError('Network request failed'))
      : Promise.resolve(next());
  });
}
const page =
  (...args: Parameters<typeof syncPage>) =>
  () =>
    jsonResponse(200, syncPage(...args));
const refusal = (status: number, code: string, headers?: Record<string, string>) => () =>
  jsonResponse(status, { code }, headers);

function sessionOf(
  store: LocalStore,
  check: SyncSession['check'] = () => Promise.resolve(verified),
): SyncSession & { onUnauthenticated: jest.Mock; requireStep: jest.Mock } {
  let marked = false;
  const downloadMark = {
    read: () => Promise.resolve(marked),
    write: () => {
      marked = true;
      return Promise.resolve();
    },
  };
  return {
    store,
    downloadMark,
    check,
    requireStep: jest.fn(() => Promise.resolve()),
    onUnauthenticated: jest.fn(),
  };
}

beforeEach(() => {
  setApiBaseUrl(API_BASE_URL);
  fetchSpy = jest.spyOn(globalThis, 'fetch');
  jest.mocked(readToken).mockResolvedValue(TOKEN);
});

afterEach(() => {
  fetchSpy.mockRestore();
  restoreApiBaseUrl();
});

describe('createSyncController', () => {
  it('downloads the whole log first, counting the live dives received', async () => {
    const tombstone = { id: 'e9', updatedAt: T1, deletedAt: T1 };
    answerPulls(
      page({ events: [syncEvent('e1', 's1'), syncEvent('e2', 's1')], hasMore: true }),
      page({ events: [syncEvent('e3', 's1'), tombstone] }),
      page(),
    );
    const controller = createSyncController();
    const counts: number[] = [];
    controller.subscribe(() => counts.push(controller.getSnapshot().receivedDives));

    const running = controller.run(sessionOf(createMemoryLocalStore()), 'automatic');
    expect(controller.getSnapshot()).toMatchObject({ isRunning: true, hasLog: undefined });
    await running;

    expect(counts).toEqual(expect.arrayContaining([0, 2, 3]));
    expect(controller.getSnapshot()).toEqual({
      isRunning: false,
      receivedDives: 3,
      hasLog: true,
      lastPulledAt: T3,
      issue: null,
    });
    expect(authorizationOf(fetchSpy.mock.calls[0]?.[1])).toBe(`Bearer ${TOKEN}`);
  });

  it('keeps « never completed » when the first download is cut', async () => {
    answerPulls(page({ events: [syncEvent('e1', 's1')], hasMore: true }));
    const controller = createSyncController();

    await controller.run(sessionOf(createMemoryLocalStore()), 'automatic');

    expect(controller.getSnapshot()).toMatchObject({ hasLog: false, issue: 'unreachable' });
  });

  it.each<[string, CheckedSession, string | null]>([
    ['the session is not verified', { status: 'unreachable' }, 'unreachable'],
    ['the token is another diver’s', { status: 'other-diver' }, null],
    ['the session has ended', { status: 'session-ended' }, null],
    [
      'the consent is asked for',
      { status: 'verified', me: meResponse({ onboarding: 'consent-required', consent: null }) },
      'account-step',
    ],
  ])('asks nothing of the sync when %s', async (_case, checked, issue) => {
    const controller = createSyncController();
    const session = sessionOf(createMemoryLocalStore({ syncState: PULLED }), () =>
      Promise.resolve(checked),
    );

    await controller.run(session, 'automatic');

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(controller.getSnapshot()).toMatchObject({ isRunning: false, issue, lastPulledAt: T1 });
  });

  it.each([
    ['client-outdated', refusal(409, 'client-outdated'), 'client-outdated'],
    ['a 500', refusal(500, 'internal'), 'unreachable'],
    ['a page off contract', () => jsonResponse(200, { sites: null }), 'failed'],
  ])('stops on %s, the log kept', async (_case, answer, issue) => {
    answerPulls(answer);
    const controller = createSyncController();

    await controller.run(sessionOf(createMemoryLocalStore({ syncState: PULLED })), 'automatic');

    expect(controller.getSnapshot()).toMatchObject({ issue, lastPulledAt: T1 });
  });

  it.each([
    ['consent-required', 'consent-required'],
    ['onboarding-required', 'profile-required'],
  ] as const)(
    'leaves the log at once when the sync itself is refused (%s), then checks again',
    async (code, onboarding) => {
      answerPulls(refusal(403, code));
      const check = jest
        .fn<Promise<CheckedSession>, []>()
        .mockResolvedValueOnce(verified)
        .mockResolvedValue({ status: 'verified', me: meResponse({ onboarding }) });
      const session = sessionOf(createMemoryLocalStore({ syncState: PULLED }), check);
      const controller = createSyncController();

      await controller.run(session, 'automatic');

      // Whatever the second check gets.
      expect(session.requireStep).toHaveBeenCalledWith(onboarding);
      expect(check).toHaveBeenCalledTimes(2);
      expect(controller.getSnapshot()).toMatchObject({ issue: 'account-step', lastPulledAt: T1 });
    },
  );

  it('syncs at once when the diver agreed while a cycle was finding the consent missing', async () => {
    answerPulls(page({ events: [] }), page({ events: [] }));
    let find: (checked: CheckedSession) => void = () => undefined;
    const check = jest
      .fn<Promise<CheckedSession>, []>()
      .mockReturnValueOnce(new Promise((resolve) => (find = resolve)))
      .mockResolvedValue(verified);
    const session = sessionOf(createMemoryLocalStore({ syncState: PULLED }), check);
    const controller = createSyncController();

    const running = controller.run(session, 'automatic');
    void controller.run(session, 'manual');
    find({ status: 'verified', me: meResponse({ onboarding: 'consent-required' }) });
    await running;

    expect(check).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot()).toMatchObject({ issue: null });
  });

  it('ends the session on a 401 of the pull', async () => {
    answerPulls(refusal(401, 'unauthenticated'));
    const session = sessionOf(createMemoryLocalStore({ syncState: PULLED }));

    await createSyncController().run(session, 'automatic');

    expect(session.onUnauthenticated).toHaveBeenCalledTimes(1);
  });

  it('downloads everything again on full-sync-required', async () => {
    answerPulls(refusal(409, 'full-sync-required'), page({ events: [syncEvent('e1', 's1')] }));
    const store = createMemoryLocalStore({
      syncState: PULLED,
      tables: { events: [syncEvent('gone', 's1')] },
    });
    const controller = createSyncController();

    await controller.run(sessionOf(store), 'automatic');

    expect(controller.getSnapshot()).toMatchObject({ issue: null, lastPulledAt: T3 });
    expect([...store.snapshot().tables.events.keys()]).toEqual(['e1']);
  });

  it('keeps the log readable when a full resync is cut short', async () => {
    const connection = openNodeConnection();
    await migrateDatabase(connection);
    const store = createSqliteLocalStore(connection);
    await store.transaction((tx) => tx.writeSyncState(PULLED));
    const session = { ...sessionOf(store), downloadMark: createDownloadMark(connection) };
    answerPulls(refusal(409, 'full-sync-required'), page({ hasMore: true }));

    await createSyncController().run(session, 'automatic');
    // The next launch, offline.
    const relaunched = createSyncController();
    await relaunched.run(session, 'automatic');

    expect(relaunched.getSnapshot()).toMatchObject({
      hasLog: true,
      lastPulledAt: null,
      issue: 'unreachable',
    });
  });

  it('writes nothing of a page that arrives after the purge has begun', async () => {
    const connection = openNodeConnection();
    await migrateDatabase(connection);
    const run = jest.spyOn(connection, 'runAsync');
    const session = {
      ...sessionOf(createSqliteLocalStore(connection)),
      downloadMark: createDownloadMark(connection),
    };
    let writes = 0;
    fetchSpy.mockImplementation(async () => {
      await endTransactions(connection);
      writes = run.mock.calls.length;
      return page({ events: [syncEvent('e1', 's1')] })();
    });
    const controller = createSyncController();

    await controller.run(session, 'automatic');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(writes);
    expect(controller.getSnapshot().isRunning).toBe(false);
  });

  /** Opens the check of the first cycle only once released. */
  function gatedCheck() {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const check = jest.fn(() => gate.then(() => verified));
    return { check, release: () => release() };
  }

  it('runs another cycle for a write made during one, whose push may have passed', async () => {
    answerPulls(page(), page(), page());
    const { check, release } = gatedCheck();
    const controller = createSyncController();
    const session = sessionOf(createMemoryLocalStore({ syncState: PULLED }), check);

    const running = controller.run(session, 'automatic');
    void controller.run(session, 'write');
    void controller.run(session, 'write');
    release();
    await running;

    expect(check).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot()).toMatchObject({ isRunning: false, issue: null });
  });

  it('does not insist after a failure: the write goes with the next cycle', async () => {
    answerPulls();
    const { check, release } = gatedCheck();
    const controller = createSyncController();
    const session = sessionOf(createMemoryLocalStore({ syncState: PULLED }), check);

    const running = controller.run(session, 'automatic');
    void controller.run(session, 'write');
    release();
    await running;

    expect(check).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().issue).toBe('unreachable');
  });

  it('ends the session when its token is gone', async () => {
    jest.mocked(readToken).mockResolvedValue(null);
    const session = sessionOf(createMemoryLocalStore());

    await createSyncController().run(session, 'automatic');

    expect(session.onUnauthenticated).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    [undefined, 60_000],
    [5, 5_000],
  ])('waits after a 429 of the session check (Retry-After: %s)', async (retryAfterS, delay) => {
    let time = 0;
    const check = jest.fn(() =>
      Promise.resolve<CheckedSession>({ status: 'throttled', retryAfterS }),
    );
    const session = sessionOf(createMemoryLocalStore(), check);
    const controller = createSyncController(() => time);

    await controller.run(session, 'automatic');
    time = delay - 1;
    await controller.run(session, 'automatic');
    expect(check).toHaveBeenCalledTimes(1);
    time = delay;
    await controller.run(session, 'automatic');

    expect(check).toHaveBeenCalledTimes(2);
  });

  it('waits for the delay of a 429, unless the diver asks', async () => {
    let time = 0;
    const controller = createSyncController(() => time);
    const session = sessionOf(createMemoryLocalStore({ syncState: PULLED }));
    answerPulls(refusal(429, 'too-many-attempts', { 'Retry-After': '30' }), page(), page());

    await controller.run(session, 'automatic');
    expect(controller.getSnapshot().issue).toBe('throttled');

    time = 29_000;
    await controller.run(session, 'automatic');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    await controller.run(session, 'manual');
    expect(controller.getSnapshot().issue).toBeNull();
    time = 30_000;
    await controller.run(session, 'automatic');
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('says how long is left to wait, never « now » right after a 429', async () => {
    let time = 0;
    const controller = createSyncController(() => time);
    expect(controller.throttledForMs()).toBe(0);
    const session = sessionOf(createMemoryLocalStore(), () =>
      Promise.resolve<CheckedSession>({ status: 'throttled', retryAfterS: 0 }),
    );

    await controller.run(session, 'automatic');
    expect(controller.throttledForMs()).toBe(1000);
    time = 5000;
    expect(controller.throttledForMs()).toBe(0);
  });

  it('waits longer after each 429 in a row, until a cycle gets through', async () => {
    const controller = createSyncController(() => 0);
    const throttled: CheckedSession = { status: 'throttled', retryAfterS: 0 };
    const answers: CheckedSession[] = [
      ...Array<CheckedSession>(9).fill(throttled),
      { status: 'unreachable' },
      throttled,
    ];
    const session = sessionOf(createMemoryLocalStore(), () =>
      Promise.resolve(answers.shift() ?? verified),
    );
    const waits: number[] = [];
    for (let cycle = 0; cycle < 11; cycle += 1) {
      await controller.run(session, 'manual');
      waits.push(controller.throttledForMs() / 1000);
    }
    expect(waits.slice(0, 9)).toEqual([1, 2, 4, 8, 16, 32, 64, 64, 64]);
    expect(waits.at(-1)).toBe(1);
  });

  it('runs one cycle at a time, and again when one asked for meanwhile was cut', async () => {
    const checks: CheckedSession[] = [{ status: 'unreachable' }, verified];
    const check = jest.fn(() => Promise.resolve(checks.shift() ?? verified));
    const session = sessionOf(createMemoryLocalStore({ syncState: PULLED }), check);
    answerPulls(page());
    const controller = createSyncController();

    const first = controller.run(session, 'automatic');
    const second = controller.run(session, 'automatic');
    expect(second).toBe(first);
    await first;

    expect(check).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot().issue).toBeNull();
  });

  it('reports a failure of the local store, without rejecting', async () => {
    const store: LocalStore = { transaction: () => Promise.reject(new Error('disk I/O error')) };
    const controller = createSyncController();

    await controller.run(sessionOf(store), 'manual');

    expect(controller.getSnapshot()).toMatchObject({ isRunning: false, issue: 'failed' });
  });
});
