import { describe, expect, it } from 'vitest';
import { applyPage } from './applyPage';
import type { LocalStore, LocalStoreTransaction } from './localStore';
import { createMemoryLocalStore, type MemoryLocalStore } from '../testing/sync/memoryLocalStore';
import {
  T2,
  T3,
  siteTombstone,
  syncBuddy,
  syncEvent,
  syncLevel,
  syncPage,
  syncParticipation,
  syncSite,
  tombstone,
} from '../testing/sync/syncFixtures';

/** The ids of a table of the committed state, sorted. */
function idsOf(store: MemoryLocalStore, table: 'sites' | 'buddies' | 'events' | 'participations') {
  return [...store.snapshot().tables[table].keys()].sort();
}

/** `store` whose transactions reject on `method`, after the writes made before it. */
function failingOn(store: LocalStore, method: keyof LocalStoreTransaction): LocalStore {
  return {
    transaction: (work) =>
      store.transaction((tx) =>
        work({ ...tx, [method]: () => Promise.reject(new Error('disk full')) }),
      ),
  };
}

describe('applyPage', () => {
  it('upserts the live rows of every table', async () => {
    const store = createMemoryLocalStore({ tables: { sites: [syncSite('s1', { name: 'Old' })] } });
    const participation = syncParticipation('p1', 'e1', { buddyIds: ['b1'] });

    await applyPage(
      store,
      syncPage({
        sites: [syncSite('s1', { name: 'New', updatedAt: T2 }), syncSite('s2')],
        buddies: [syncBuddy('b1')],
        events: [syncEvent('e1', 's1')],
        participations: [participation],
      }),
    );

    const { tables } = store.snapshot();
    expect(tables.sites.get('s1')?.name).toBe('New');
    expect(idsOf(store, 'sites')).toEqual(['s1', 's2']);
    expect(tables.buddies.get('b1')).toEqual(syncBuddy('b1'));
    expect(tables.events.get('e1')).toEqual(syncEvent('e1', 's1'));
    expect(tables.participations.get('p1')).toEqual(participation);
  });

  it('removes the rows of tombstones, absent rows included', async () => {
    const store = createMemoryLocalStore({
      tables: {
        sites: [syncSite('s1'), syncSite('s2')],
        buddies: [syncBuddy('b1')],
        events: [syncEvent('e1', 's2')],
        participations: [syncParticipation('p1', 'e1')],
      },
    });

    const counts = await applyPage(
      store,
      syncPage({
        sites: [siteTombstone('s1'), siteTombstone('unknown')],
        buddies: [tombstone('b1')],
        events: [tombstone('e1')],
        participations: [tombstone('p1')],
      }),
    );

    expect(idsOf(store, 'sites')).toEqual(['s2']);
    expect(idsOf(store, 'buddies')).toEqual([]);
    expect(idsOf(store, 'events')).toEqual([]);
    expect(idsOf(store, 'participations')).toEqual([]);
    expect(counts).toEqual({ upserted: 0, deleted: 5, levelsReplaced: false });
  });

  it('removes the participations of a removed event before their own tombstones come', async () => {
    const store = createMemoryLocalStore({
      tables: {
        events: [syncEvent('e1', 's1'), syncEvent('e2', 's1')],
        participations: [syncParticipation('p1', 'e1'), syncParticipation('p2', 'e2')],
      },
    });

    await applyPage(store, syncPage({ events: [tombstone('e1')] }));

    expect(idsOf(store, 'participations')).toEqual(['p2']);
  });

  it('takes a removed buddy out of the participations that name it', async () => {
    const store = createMemoryLocalStore({
      tables: {
        buddies: [syncBuddy('b1'), syncBuddy('b2')],
        participations: [syncParticipation('p1', 'e1', { buddyIds: ['b1', 'b2'] })],
      },
    });

    await applyPage(store, syncPage({ buddies: [tombstone('b1')] }));

    expect(store.snapshot().tables.participations.get('p1')?.buddyIds).toEqual(['b2']);
  });

  it('moves the local events of a merged site to its target before removing it', async () => {
    const store = createMemoryLocalStore({
      tables: {
        sites: [syncSite('s1'), syncSite('s2')],
        events: [syncEvent('e1', 's1'), syncEvent('e2', 's1'), syncEvent('e3', 's2')],
      },
    });

    await applyPage(store, syncPage({ sites: [siteTombstone('s1', 's2')] }));

    const { events } = store.snapshot().tables;
    expect([...events.values()].map(({ id, siteId }) => [id, siteId])).toEqual([
      ['e1', 's2'],
      ['e2', 's2'],
      ['e3', 's2'],
    ]);
    expect(idsOf(store, 'sites')).toEqual(['s2']);
  });

  it('re-points the events before the merged site goes', async () => {
    const calls: string[] = [];
    const inner = createMemoryLocalStore({ tables: { sites: [syncSite('s1'), syncSite('s2')] } });
    const recording: LocalStore = {
      transaction: (work) =>
        inner.transaction((tx) =>
          work({
            ...tx,
            repointEvents: (from, to) => {
              calls.push(`repoint ${from} ${to}`);
              return tx.repointEvents(from, to);
            },
            delete: (table, id) => {
              calls.push(`delete ${table} ${id}`);
              return tx.delete(table, id);
            },
          }),
        ),
    };

    await applyPage(recording, syncPage({ sites: [siteTombstone('s1', 's2')] }));

    expect(calls).toEqual(['repoint s1 s2', 'delete sites s1']);
  });

  it('leaves the events of a site removed without merge where they are', async () => {
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1')], events: [syncEvent('e1', 's1')] },
    });

    await applyPage(store, syncPage({ sites: [siteTombstone('s1', null)] }));

    expect(store.snapshot().tables.events.get('e1')?.siteId).toBe('s1');
  });

  it('replaces the levels when the page serves them, keeps them when it does not', async () => {
    const store = createMemoryLocalStore({ levels: [syncLevel('old')] });

    const kept = await applyPage(store, syncPage({ levels: null }));
    expect(store.snapshot().levels).toEqual([syncLevel('old')]);
    expect(kept.levelsReplaced).toBe(false);

    const levels = [syncLevel('n1'), syncLevel('n2', { rank: 2, isActive: false })];
    const replaced = await applyPage(store, syncPage({ levels }));
    expect(store.snapshot().levels).toEqual(levels);
    expect(replaced.levelsReplaced).toBe(true);

    await applyPage(store, syncPage({ levels: [] }));
    expect(store.snapshot().levels).toEqual([]);
  });

  it('writes the sync state on the last page only', async () => {
    const store = createMemoryLocalStore();

    await applyPage(store, syncPage({ hasMore: true, nextCursor: 'c1' }));
    expect(store.snapshot().syncState).toEqual({ cursor: null, lastPulledAt: null });

    await applyPage(store, syncPage({ hasMore: false, nextCursor: 'c2', serverTime: T3 }));
    expect(store.snapshot().syncState).toEqual({ cursor: 'c2', lastPulledAt: T3 });
  });

  it('gives the same state when the same page is applied twice', async () => {
    const store = createMemoryLocalStore({
      tables: {
        sites: [syncSite('s1'), syncSite('s9')],
        buddies: [syncBuddy('b9')],
        events: [syncEvent('e9', 's9')],
        participations: [syncParticipation('p9', 'e9', { buddyIds: ['b9'] })],
      },
    });
    const page = syncPage({
      sites: [syncSite('s2'), siteTombstone('s9', 's2')],
      buddies: [syncBuddy('b1'), tombstone('b9')],
      events: [syncEvent('e1', 's2')],
      participations: [syncParticipation('p1', 'e1', { buddyIds: ['b1'] })],
      levels: [syncLevel('n1')],
    });

    const first = await applyPage(store, page);
    const once = store.snapshot();
    const second = await applyPage(store, page);

    expect(store.snapshot()).toEqual(once);
    expect(second).toEqual(first);
  });

  it('leaves the store untouched when its transaction fails', async () => {
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1')], events: [syncEvent('e1', 's1')] },
      levels: [syncLevel('old')],
    });
    const before = store.snapshot();

    await expect(
      applyPage(
        failingOn(store, 'writeSyncState'),
        syncPage({
          sites: [syncSite('s2'), siteTombstone('s1', 's2')],
          levels: [syncLevel('n1')],
        }),
      ),
    ).rejects.toThrow('disk full');

    expect(store.snapshot()).toEqual(before);
  });

  it('returns the rows written and removed', async () => {
    const counts = await applyPage(
      createMemoryLocalStore(),
      syncPage({
        sites: [syncSite('s1'), siteTombstone('s2')],
        buddies: [syncBuddy('b1'), syncBuddy('b2')],
        events: [syncEvent('e1', 's1'), tombstone('e2')],
        participations: [syncParticipation('p1', 'e1'), tombstone('p2')],
        levels: [syncLevel('n1')],
      }),
    );

    expect(counts).toEqual({ upserted: 5, deleted: 3, levelsReplaced: true });
  });
});
