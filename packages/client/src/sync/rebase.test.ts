import { describe, expect, it } from 'vitest';
import { ApiError } from '../http';
import type { LocalStore, LocalStoreTransaction, OutboxEntry } from './localStore';
import { fullResync, rebaseOutbox, type ServedIds } from './rebase';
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
  siteTombstone,
  syncBuddy,
  syncDiveBuddy,
  syncEvent,
  syncPage,
  syncParticipation,
  syncSite,
  tombstone,
} from '../testing/sync/syncFixtures';

const entry = (seq: number, change: OutboxEntry['change'], id: string): OutboxEntry => ({
  ...outboxEntry(seq, change),
  id,
});

describe('fullResync', () => {
  it('pulls from the start, removes the rows the server lost and rebases the outbox', async () => {
    const created = entry(1, diveChange('e-new', 's-gone', null), 'e-new');
    const purgedEdit = entry(2, siteChange('s-purged', T1), 's-purged');
    const deletedEdit = entry(3, diveChange('e-dead', 's1', T1), 'e-dead');
    const store = createMemoryLocalStore({
      tables: {
        sites: [syncSite('s1'), syncSite('s-gone'), syncSite('s-purged'), syncSite('s-old')],
        buddies: [syncBuddy('b-old')],
        events: [syncEvent('e1', 's1'), syncEvent('e-old', 's-old'), syncEvent('e-new', 's-gone')],
        participations: [syncParticipation('p-old', 'e-old'), syncParticipation('p-new', 'e-new')],
      },
      syncState: { cursor: 'old', lastPulledAt: T1 },
      outbox: [created, purgedEdit, deletedEdit],
    });
    const { api, pulls } = scriptedSyncApi({
      pulls: [
        syncPage({ sites: [syncSite('s1')], hasMore: true, nextCursor: 'c1' }),
        syncPage({ events: [syncEvent('e1', 's1'), tombstone('e-dead')], nextCursor: 'c2' }),
      ],
    });

    const outcome = await fullResync({ api, store });

    expect(pulls.map(({ cursor }) => cursor)).toEqual([null, 'c1']);
    expect(outcome.kind).toBe('completed');
    expect(outcome.summary.abandoned).toEqual([purgedEdit]);
    const { tables, outbox, syncState } = store.snapshot();
    expect(outbox).toEqual([
      created,
      {
        ...deletedEdit,
        serverCopy: { kind: 'dive', event: tombstone('e-dead'), participation: null },
      },
    ]);
    expect([...tables.sites.keys()].sort()).toEqual(['s-gone', 's1']);
    expect([...tables.buddies.keys()]).toEqual([]);
    expect([...tables.events.keys()].sort()).toEqual(['e-new', 'e1']);
    expect([...tables.participations.keys()]).toEqual(['p-new']);
    expect(syncState).toEqual({ cursor: 'c2', lastPulledAt: T3 });
    expect(outcome.summary.deleted).toBe(5);
  });

  it('leaves no retained state when cut short', async () => {
    const store = createMemoryLocalStore({ syncState: { cursor: 'old', lastPulledAt: T2 } });
    const { api } = scriptedSyncApi({
      pulls: [syncPage({ hasMore: true }), new ApiError('network', 'offline')],
    });

    await expect(fullResync({ api, store })).rejects.toThrow('offline');
    expect(store.snapshot().syncState).toEqual({ cursor: null, lastPulledAt: null });
  });

  it('stops on client-outdated', async () => {
    const store = createMemoryLocalStore();
    const { api } = scriptedSyncApi({
      pulls: [new ApiError('http', 'HTTP 409', { status: 409, code: 'client-outdated' })],
    });

    expect((await fullResync({ api, store })).kind).toBe('client-outdated');
  });
});

const served = (ids: Partial<{ [T in keyof ServedIds]: string[] }>): ServedIds => ({
  sites: new Set(ids.sites ?? []),
  buddies: new Set(ids.buddies ?? []),
  events: new Set(ids.events ?? []),
  participations: new Set(ids.participations ?? []),
});

/** `store` whose transactions reject on `method`, after the writes made before it. */
function failingOn(store: LocalStore, method: keyof LocalStoreTransaction): LocalStore {
  return {
    transaction: (work) =>
      store.transaction((tx) =>
        work({ ...tx, [method]: () => Promise.reject(new Error('disk full')) }),
      ),
  };
}

const idsOf = (ids: Iterable<string>): string[] => [...ids].sort();

describe('rebaseOutbox', () => {
  it('removes the rows the server lost, except what the remaining entries hold or name', async () => {
    const createdDive = outboxEntry(
      1,
      diveChange('e-new', 's-named', null, { buddies: [syncDiveBuddy('b-named')] }),
    );
    const createdSite = outboxEntry(2, siteChange('s-held', null));
    const lostDive = outboxEntry(
      3,
      diveChange('e-lost', 's-lost', T1, { buddies: [syncDiveBuddy('b-lost')] }),
    );
    const lostSite = outboxEntry(4, siteChange('s-purged', T1));
    const lostDelete = outboxEntry(5, diveDeleteChange('e-purged', T1));
    const lostBlocked = outboxEntry(6, siteChange('s-blocked', T1), {
      kind: 'failed',
      code: 'not-found',
    });
    const deadEdit = outboxEntry(7, diveChange('e-tomb', 's-kept', T1));
    const store = createMemoryLocalStore({
      tables: {
        sites: [
          syncSite('s-kept'),
          syncSite('s-held'),
          syncSite('s-named'),
          syncSite('s-lost'),
          syncSite('s-purged'),
          syncSite('s-blocked'),
        ],
        buddies: [syncBuddy('b-kept'), syncBuddy('b-named'), syncBuddy('b-lost')],
        events: [syncEvent('e-new', 's-named'), syncEvent('e-lost', 's-lost')],
        participations: [
          syncParticipation('p-new', 'e-new', { buddyIds: ['b-named'] }),
          syncParticipation('p-lost', 'e-lost', { buddyIds: ['b-lost'] }),
        ],
      },
      outbox: [createdDive, createdSite, lostDive, lostSite, lostDelete, lostBlocked, deadEdit],
      conflictDrafts: [
        {
          id: 'e-purged',
          change: diveChange('e-purged', 's-lost', T1),
          reason: 'conflict',
          current: null,
          writtenAt: null,
        },
      ],
    });

    const result = await store.transaction((tx) =>
      rebaseOutbox(tx, served({ sites: ['s-kept'], buddies: ['b-kept'], events: ['e-tomb'] })),
    );

    expect(result.abandoned).toEqual([lostDive, lostSite, lostDelete, lostBlocked]);
    const { tables, outbox, conflictDrafts } = store.snapshot();
    // For the diver to be told, once, what was lost; nothing to tell of a deletion.
    expect([...conflictDrafts.values()]).toEqual([
      { id: 'e-lost', change: lostDive.change, reason: 'purged', current: null, writtenAt: null },
    ]);
    expect(outbox).toEqual([createdDive, createdSite, deadEdit]);
    expect(idsOf(tables.sites.keys())).toEqual(['s-held', 's-kept', 's-named']);
    expect(idsOf(tables.buddies.keys())).toEqual(['b-kept', 'b-named']);
    expect(idsOf(tables.events.keys())).toEqual(['e-new']);
    expect(idsOf(tables.participations.keys())).toEqual(['p-new']);
    // p-lost, e-lost, b-lost, s-lost, s-purged, s-blocked.
    expect(result.deleted).toBe(6);
  });

  it('compares the ids it served and the local ones without case', async () => {
    const upperSite = '0193A1B2-C3D4-7E5F-8A9B-0C1D2E3F4A5B';
    const upperEvent = '0193A1B2-C3D4-7E5F-8A9B-0C1D2E3F4A5C';
    const heldDive = outboxEntry(1, diveChange(upperEvent, 's-local', T1));
    const store = createMemoryLocalStore({
      tables: {
        sites: [syncSite(upperSite), syncSite('S-LOCAL')],
        events: [syncEvent(upperEvent, 'S-LOCAL')],
        participations: [syncParticipation('p1', upperEvent)],
      },
      outbox: [heldDive],
    });

    const result = await store.transaction((tx) =>
      rebaseOutbox(
        tx,
        served({ sites: [upperSite.toLowerCase()], events: [upperEvent.toLowerCase()] }),
      ),
    );

    expect(result).toEqual({ deleted: 0, abandoned: [] });
    expect(store.snapshot().outbox).toEqual([heldDive]);
  });
});

describe('fullResync, in depth', () => {
  it('serves the ids of its pages without case to the rebase', async () => {
    const upper = '0193A1B2-C3D4-7E5F-8A9B-0C1D2E3F4A5B';
    const edit = outboxEntry(1, siteChange(upper.toLowerCase(), T1));
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite(upper.toLowerCase())] },
      outbox: [edit],
    });
    const { api } = scriptedSyncApi({ pulls: [syncPage({ sites: [syncSite(upper)] })] });

    const outcome = await fullResync({ api, store });

    expect(outcome.summary).toMatchObject({ deleted: 0, abandoned: [] });
    expect(outcome.summary.pull.held).toBe(1);
    expect(store.snapshot().outbox).toEqual([
      { ...edit, serverCopy: { kind: 'site', row: syncSite(upper) } },
    ]);
  });

  it('keeps an entry whose record came back as a tombstone, and its row', async () => {
    const edit = outboxEntry(1, siteChange('s1', T1, { name: 'Mine' }));
    const local = syncSite('s1', { name: 'Mine' });
    const store = createMemoryLocalStore({ tables: { sites: [local] }, outbox: [edit] });
    const { api } = scriptedSyncApi({ pulls: [syncPage({ sites: [siteTombstone('s1')] })] });

    const outcome = await fullResync({ api, store });

    expect(outcome.summary).toMatchObject({ deleted: 0, abandoned: [] });
    expect(store.snapshot().outbox).toEqual([
      { ...edit, serverCopy: { kind: 'site', row: siteTombstone('s1') } },
    ]);
    expect(store.snapshot().tables.sites.get('s1')).toEqual(local);
  });

  it('retains no state and removes nothing when its rebase fails', async () => {
    const lost = outboxEntry(1, siteChange('s-purged', T1));
    const memory = createMemoryLocalStore({
      tables: { sites: [syncSite('s-purged')] },
      syncState: { cursor: 'old', lastPulledAt: T1 },
      outbox: [lost],
    });
    const { api } = scriptedSyncApi({ pulls: [syncPage({ sites: [syncSite('s1')] })] });

    await expect(fullResync({ api, store: failingOn(memory, 'listIds') })).rejects.toThrow(
      'disk full',
    );

    const { syncState, outbox, tables } = memory.snapshot();
    expect(syncState).toEqual({ cursor: null, lastPulledAt: null });
    expect(outbox).toEqual([lost]);
    expect(idsOf(tables.sites.keys())).toEqual(['s-purged', 's1']);
  });

  it('refuses a full-sync-required answered to a pull from the start', async () => {
    const store = createMemoryLocalStore();
    const { api } = scriptedSyncApi({
      pulls: [new ApiError('http', 'HTTP 409', { status: 409, code: 'full-sync-required' })],
    });

    await expect(fullResync({ api, store })).rejects.toThrow(
      'A pull from the start cannot be past the purge horizon.',
    );
  });
});

describe('fullResync and the server copies', () => {
  it('gives a kept creation the server copy of the full pull: none when it was not served', async () => {
    const lostCreation = outboxEntry(1, siteChange('s-new', null), null, {
      serverCopy: { kind: 'site', row: syncSite('s-new') },
    });
    const servedCreation = outboxEntry(2, siteChange('s-served', null));
    const store = createMemoryLocalStore({ outbox: [lostCreation, servedCreation] });
    const served = syncSite('s-served', { updatedAt: T2 });
    const { api } = scriptedSyncApi({ pulls: [syncPage({ sites: [served] })] });

    await fullResync({ api, store });

    expect(store.snapshot().outbox).toEqual([
      { ...lostCreation, serverCopy: null },
      { ...servedCreation, serverCopy: { kind: 'site', row: served } },
    ]);
  });
});
