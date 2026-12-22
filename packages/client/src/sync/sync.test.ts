import { describe, expect, it } from 'vitest';
import { ApiError } from '../http';
import type { OutboxEntry } from './localStore';
import { abandonLocalWrite, recordDiveDelete, recordDiveWrite, recordSiteWrite } from './outbox';
import { syncCycle } from './sync';
import type { SyncApi } from './syncApi';
import { createMemoryLocalStore } from '../testing/sync/memoryLocalStore';
import { scriptedSyncApi } from '../testing/sync/scriptedSyncApi';
import {
  T1,
  T2,
  T3,
  diveChange,
  diveDeleteChange,
  outboxEntry,
  siteChange,
  syncDiveWrite,
  syncEvent,
  syncPage,
  syncParticipation,
  syncPushAnswer,
  syncSite,
  syncSiteWrite,
  tombstone,
} from '../testing/sync/syncFixtures';

const RETAINED = { cursor: 'retained', lastPulledAt: T1 };

const pending = (id: string, seq = 1): OutboxEntry => outboxEntry(seq, siteChange(id, T1));

/** `entry` once handed to a push (`markOutboxSent`). */
const asSent = (entry: OutboxEntry): OutboxEntry => ({ ...entry, sent: true });

const httpError = (status: number, code?: string, retryAfterS?: number) =>
  new ApiError('http', `HTTP ${status}`, { status, code, retryAfterS });

const applied = (id: string) => syncPushAnswer([{ status: 'applied', id, updatedAt: T2 }]);

describe('syncCycle', () => {
  it('pushes then pulls', async () => {
    const store = createMemoryLocalStore({ syncState: RETAINED, outbox: [pending('s1')] });
    const { api, pulls, pushes } = scriptedSyncApi({
      pushes: [applied('s1')],
      pulls: [syncPage({ sites: [syncSite('s1', { updatedAt: T2 })] })],
    });

    const outcome = await syncCycle({ api, store });

    expect(outcome.kind).toBe('completed');
    expect(outcome.summary.push.applied).toBe(1);
    expect(outcome.summary.pull.pages).toBe(1);
    expect(outcome.summary.resync).toBeNull();
    expect(pushes[0]?.lastPulledAt).toBe(T1);
    expect(pulls[0]?.cursor).toBe('retained');
    expect(store.snapshot().syncState).toEqual({ cursor: 'cursor-end', lastPulledAt: T3 });
  });

  it('starts a device that never pulled with a full pull, and pushes nothing before it', async () => {
    const store = createMemoryLocalStore();
    const { api, pulls, pushes } = scriptedSyncApi({
      pulls: [syncPage({ sites: [syncSite('s1')] }), syncPage({ nextCursor: 'next' })],
    });

    const outcome = await syncCycle({ api, store });

    expect(outcome.kind).toBe('completed');
    expect(outcome.summary.resync?.pull.pages).toBe(1);
    expect(pushes).toEqual([]);
    expect(pulls.map(({ cursor }) => cursor)).toEqual([null, 'cursor-end']);
  });

  it('runs the full resync when the push asks for it, then pushes again', async () => {
    const store = createMemoryLocalStore({ syncState: RETAINED, outbox: [pending('s1')] });
    const { api, pushes } = scriptedSyncApi({
      pushes: [httpError(409, 'full-sync-required'), applied('s1')],
      pulls: [syncPage({ sites: [syncSite('s1')] }), syncPage()],
    });

    const outcome = await syncCycle({ api, store });

    expect(outcome.kind).toBe('completed');
    expect(outcome.summary.resync).not.toBeNull();
    expect(pushes.map(({ lastPulledAt }) => lastPulledAt)).toEqual([T1, T3]);
    expect(store.snapshot().outbox).toEqual([]);
  });

  it('reports each page once applied, those of the full resync included', async () => {
    const store = createMemoryLocalStore();
    const { api } = scriptedSyncApi({
      pulls: [
        syncPage({ sites: [syncSite('s1')], hasMore: true }),
        syncPage({ sites: [syncSite('s2')] }),
        syncPage(),
      ],
    });
    const sites: number[] = [];

    await syncCycle({
      api,
      store,
      onPage: (page) => {
        sites.push(page.sites.length);
      },
    });

    expect(sites).toEqual([1, 1, 0]);
  });

  it('stops on a 401 with the batches already settled kept', async () => {
    const outbox = Array.from({ length: 26 }, (_, index) => pending(`s${index}`, index + 1));
    const store = createMemoryLocalStore({ syncState: RETAINED, outbox });
    const appliedAll = (request: { changes: ReadonlyArray<OutboxEntry['change']> }) =>
      syncPushAnswer(
        request.changes.map((change) => ({
          status: 'applied' as const,
          id: change.kind === 'site' ? change.record.id : '',
          updatedAt: T2,
        })),
      );
    const { api } = scriptedSyncApi({ pushes: [appliedAll, httpError(401)] });

    const outcome = await syncCycle({ api, store });

    expect(outcome.kind).toBe('unauthenticated');
    expect(outcome.summary.push.applied).toBe(25);
    expect(store.snapshot().outbox.map(({ id }) => id)).toEqual(['s25']);
  });

  it.each([
    [httpError(403, 'consent-required'), { kind: 'consent-required' }],
    [httpError(403, 'onboarding-required'), { kind: 'onboarding-required' }],
    [httpError(429, 'too-many-attempts', 6), { kind: 'throttled', retryAfterS: 6 }],
    [httpError(409, 'client-outdated'), { kind: 'client-outdated' }],
  ])('stops on %s', async (error, stop) => {
    const store = createMemoryLocalStore({ syncState: RETAINED });
    const { api } = scriptedSyncApi({ pulls: [error] });

    expect(await syncCycle({ api, store })).toMatchObject(stop);
  });

  it('throws any other error', async () => {
    const store = createMemoryLocalStore({ syncState: RETAINED });
    const { api } = scriptedSyncApi({ pulls: [httpError(500)] });

    await expect(syncCycle({ api, store })).rejects.toThrow('HTTP 500');
  });
});

/** `api` with each call logged as `push` or `pull`, in order. */
function logged(api: SyncApi, log: string[]): SyncApi {
  return {
    pull: (request) => {
      log.push('pull');
      return api.pull(request);
    },
    push: (request) => {
      log.push('push');
      return api.push(request);
    },
  };
}

const appliedAll = (request: { changes: ReadonlyArray<OutboxEntry['change']> }) =>
  syncPushAnswer(
    request.changes.map((change) => ({
      status: 'applied' as const,
      id: change.kind === 'site' ? change.record.id : '',
      updatedAt: T2,
    })),
  );

const FULL_SYNC = httpError(409, 'full-sync-required');

describe('syncCycle, in depth', () => {
  it('pushes before it pulls', async () => {
    const store = createMemoryLocalStore({ syncState: RETAINED, outbox: [pending('s1')] });
    const { api } = scriptedSyncApi({ pushes: [applied('s1')], pulls: [syncPage()] });
    const log: string[] = [];

    await syncCycle({ api: logged(api, log), store });

    expect(log).toEqual(['push', 'pull']);
  });

  it('pulls nothing on a first connection before its full pull, then pushes what waited', async () => {
    const waiting = outboxEntry(1, siteChange('s-new', null));
    const store = createMemoryLocalStore({ outbox: [waiting] });
    const { api, pulls, pushes } = scriptedSyncApi({
      pulls: [syncPage({ hasMore: true, nextCursor: 'c1' }), syncPage(), syncPage()],
      pushes: [applied('s-new')],
    });
    const log: string[] = [];

    const outcome = await syncCycle({ api: logged(api, log), store });

    expect(outcome.kind).toBe('completed');
    expect(log).toEqual(['pull', 'pull', 'push', 'pull']);
    expect(pulls.map(({ cursor }) => cursor)).toEqual([null, 'c1', 'cursor-end']);
    expect(pushes[0]?.lastPulledAt).toBe(T3);
    expect(outcome.summary.resync).toEqual({
      pull: { pages: 2, upserted: 0, deleted: 0, held: 0, levelsReplaced: false },
      deleted: 0,
      abandoned: [],
    });
    expect(store.snapshot().outbox).toEqual([]);
  });

  it('counts both pushes and the resync when the push asks for a full sync mid-way', async () => {
    const outbox = Array.from({ length: 26 }, (_, index) =>
      outboxEntry(index + 1, siteChange(`s${index}`, null)),
    );
    const lost = outboxEntry(27, siteChange('s-purged', T1));
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s-purged'), syncSite('s-old')] },
      syncState: RETAINED,
      outbox: [...outbox, lost],
    });
    const { api, pushes } = scriptedSyncApi({
      pushes: [appliedAll, FULL_SYNC, appliedAll],
      pulls: [syncPage(), syncPage()],
    });

    const outcome = await syncCycle({ api, store });

    expect(outcome.kind).toBe('completed');
    expect(pushes.map(({ changes }) => changes.length)).toEqual([25, 2, 1]);
    expect(outcome.summary.push).toEqual({
      batches: 2,
      applied: 26,
      conflicts: 0,
      merged: 0,
      blocked: 0,
    });
    expect(outcome.summary.resync).toMatchObject({ deleted: 2, abandoned: [asSent(lost)] });
    expect(outcome.summary.pull.pages).toBe(1);
    expect(store.snapshot().outbox).toEqual([]);
  });

  it('runs the full resync when the pull asks for it, then pushes again', async () => {
    const store = createMemoryLocalStore({ syncState: RETAINED });
    const { baseUpdatedAt: _base, ...site } = syncSiteWrite('s-new', null);
    const { api, pulls, pushes } = scriptedSyncApi({
      pulls: [
        () => {
          // A local write made while the cycle runs: the push after the resync takes it.
          void store.transaction((tx) => recordSiteWrite(tx, site, null));
          return FULL_SYNC;
        },
        syncPage({ sites: [syncSite('s1')] }),
      ],
      pushes: [applied('s-new')],
    });

    const outcome = await syncCycle({ api, store });

    expect(outcome.kind).toBe('completed');
    expect(pulls.map(({ cursor }) => cursor)).toEqual(['retained', null]);
    expect(pushes.map(({ changes, lastPulledAt }) => [changes, lastPulledAt])).toEqual([
      [[siteChange('s-new', null)], T3],
    ]);
    expect(outcome.summary.resync?.pull.pages).toBe(1);
    expect(store.snapshot().outbox).toEqual([]);
    expect(store.snapshot().syncState).toEqual({ cursor: 'cursor-end', lastPulledAt: T3 });
  });

  it('throws when the server asks again for a full sync after the resync, push or pull', async () => {
    const pushTwice = createMemoryLocalStore({ syncState: RETAINED, outbox: [pending('s1')] });
    const first = scriptedSyncApi({
      pushes: [FULL_SYNC, FULL_SYNC],
      pulls: [syncPage({ sites: [syncSite('s1')] })],
    });
    await expect(syncCycle({ api: first.api, store: pushTwice })).rejects.toBe(FULL_SYNC);

    const pullAfterPush = createMemoryLocalStore({ syncState: RETAINED, outbox: [pending('s1')] });
    const second = scriptedSyncApi({
      pushes: [FULL_SYNC, applied('s1')],
      pulls: [syncPage({ sites: [syncSite('s1')] }), FULL_SYNC],
    });
    await expect(syncCycle({ api: second.api, store: pullAfterPush })).rejects.toThrow(
      'The server asked for a second full resync in one cycle.',
    );
    expect(second.pushes).toHaveLength(2);

    const firstConnection = createMemoryLocalStore();
    const third = scriptedSyncApi({ pulls: [syncPage(), FULL_SYNC] });
    await expect(syncCycle({ api: third.api, store: firstConnection })).rejects.toThrow(
      'second full resync',
    );
  });

  it('stops on a 401 mid-way with earlier batches applied and the rest kept as it was', async () => {
    const outbox = Array.from({ length: 27 }, (_, index) => pending(`s${index}`, index + 1));
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s0'), syncSite('s25')] },
      syncState: RETAINED,
      outbox,
    });
    const { api, pulls } = scriptedSyncApi({ pushes: [appliedAll, httpError(401)] });

    const outcome = await syncCycle({ api, store });

    expect(outcome).toEqual({
      kind: 'unauthenticated',
      summary: {
        push: { batches: 1, applied: 25, conflicts: 0, merged: 0, blocked: 0 },
        pull: { pages: 0, upserted: 0, deleted: 0, held: 0, levelsReplaced: false },
        resync: null,
      },
    });
    expect(pulls).toEqual([]);
    const { outbox: left, tables, syncState } = store.snapshot();
    expect(left).toEqual(outbox.slice(25).map(asSent));
    expect(tables.sites.get('s0')?.updatedAt).toBe(T2);
    expect(tables.sites.get('s25')?.updatedAt).toBe(T1);
    expect(syncState).toEqual(RETAINED);
  });

  it.each([
    [httpError(403, 'consent-required'), { kind: 'consent-required' }],
    [httpError(403, 'onboarding-required'), { kind: 'onboarding-required' }],
    [httpError(409, 'client-outdated'), { kind: 'client-outdated' }],
    [httpError(429, 'too-many-attempts', 6), { kind: 'throttled', retryAfterS: 6 }],
    [httpError(429, 'too-many-attempts'), { kind: 'throttled', retryAfterS: undefined }],
  ])('stops on %s answered to the push, the queue kept', async (error, stop) => {
    const outbox = [pending('s1')];
    const store = createMemoryLocalStore({ syncState: RETAINED, outbox });
    const { api, pulls } = scriptedSyncApi({ pushes: [error] });

    const outcome = await syncCycle({ api, store });

    expect(outcome).toEqual({ ...stop, summary: expect.anything() as unknown });
    expect(pulls).toEqual([]);
    expect(store.snapshot().outbox).toEqual(outbox.map(asSent));
  });

  it('stops on client-outdated answered to the full pull of a first connection', async () => {
    const store = createMemoryLocalStore({ outbox: [pending('s1')] });
    const { api, pushes } = scriptedSyncApi({ pulls: [httpError(409, 'client-outdated')] });

    expect((await syncCycle({ api, store })).kind).toBe('client-outdated');
    expect(pushes).toEqual([]);
  });

  it('throws an error of the push that is no stop, the queue kept', async () => {
    const outbox = [pending('s1')];
    const store = createMemoryLocalStore({ syncState: RETAINED, outbox });
    const { api } = scriptedSyncApi({ pushes: [httpError(400, 'validation-failed')] });

    await expect(syncCycle({ api, store })).rejects.toThrow('HTTP 400');
    expect(store.snapshot().outbox).toEqual(outbox.map(asSent));
  });

  it('starts an interrupted resync again on the next cycle', async () => {
    const outbox = [pending('s1')];
    const store = createMemoryLocalStore({ syncState: RETAINED, outbox });
    const interrupted = scriptedSyncApi({
      pushes: [FULL_SYNC],
      pulls: [syncPage({ hasMore: true, nextCursor: 'c1' }), new ApiError('network', 'offline')],
    });

    await expect(syncCycle({ api: interrupted.api, store })).rejects.toThrow('offline');
    expect(store.snapshot().syncState).toEqual({ cursor: null, lastPulledAt: null });
    expect(store.snapshot().outbox).toEqual(outbox.map(asSent));

    const next = scriptedSyncApi({
      pulls: [syncPage({ sites: [syncSite('s1')] }), syncPage()],
      pushes: [applied('s1')],
    });
    const outcome = await syncCycle({ api: next.api, store });

    expect(outcome.kind).toBe('completed');
    expect(next.pulls.map(({ cursor }) => cursor)).toEqual([null, 'cursor-end']);
    expect(next.pushes[0]?.lastPulledAt).toBe(T3);
    expect(store.snapshot().outbox).toEqual([]);
  });
});

describe('syncCycle and the fixes of the outbox', () => {
  it('deletes on the server a dive deleted while its creation was being pushed', async () => {
    const { baseUpdatedAt: _base, ...dive } = syncDiveWrite('e1', 's1', null);
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1')] },
      syncState: RETAINED,
    });
    await store.transaction(async (tx) => {
      await recordDiveWrite(tx, dive, null);
      await tx.upsert('events', syncEvent('e1', 's1'));
      await tx.upsert('participations', syncParticipation('p-local', 'e1'));
    });
    const { api, pushes } = scriptedSyncApi({
      pushes: [
        () => {
          // The diver deletes the dive while its creation is on its way.
          void store.transaction(async (tx) => {
            await recordDiveDelete(tx, 'e1', null);
            await tx.delete('events', 'e1');
          });
          return applied('e1');
        },
        syncPushAnswer([{ status: 'applied', id: 'e1', updatedAt: T3 }]),
      ],
      pulls: [syncPage({ events: [tombstone('e1')], participations: [tombstone('p-server')] })],
    });

    const outcome = await syncCycle({ api, store });

    expect(outcome.kind).toBe('completed');
    expect(pushes.map(({ changes }) => changes)).toEqual([
      [diveChange('e1', 's1', null)],
      [diveDeleteChange('e1', T2)],
    ]);
    const { outbox, tables } = store.snapshot();
    expect(outbox).toEqual([]);
    expect(tables.events.size + tables.participations.size).toBe(0);
  });

  it('runs a full resync after a local write abandoned with an unknown server copy', async () => {
    const pushed = syncSite('s1', { name: 'Pushed', updatedAt: T2 });
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1', { name: 'Mine' })] },
      syncState: RETAINED,
      outbox: [outboxEntry(1, siteChange('s1', T1, { name: 'Mine' }))],
    });
    await store.transaction((tx) => abandonLocalWrite(tx, 's1'));
    const { api, pulls, pushes } = scriptedSyncApi({
      pulls: [syncPage({ sites: [pushed] }), syncPage()],
    });

    const outcome = await syncCycle({ api, store });

    expect(outcome.kind).toBe('completed');
    expect(outcome.summary.resync?.pull.pages).toBe(1);
    expect(pulls.map(({ cursor }) => cursor)).toEqual([null, 'cursor-end']);
    expect(pushes).toEqual([]);
    expect(store.snapshot().tables.sites.get('s1')).toEqual(pushed);
  });
});
