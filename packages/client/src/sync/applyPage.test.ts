import { describe, expect, it } from 'vitest';
import { applyPage } from './applyPage';
import type { LocalStore, LocalStoreTransaction } from './localStore';
import { createMemoryLocalStore, type MemoryLocalStore } from '../testing/sync/memoryLocalStore';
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
    expect(counts).toEqual({ upserted: 0, deleted: 5, held: 0, levelsReplaced: false });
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

    expect(counts).toEqual({ upserted: 5, deleted: 3, held: 0, levelsReplaced: true });
  });

  it('leaves the rows the outbox holds as they are, and still retains the state', async () => {
    const localSite = syncSite('s1', { name: 'Mine' });
    const localEvent = syncEvent('e1', 's1');
    const localParticipation = syncParticipation('p1', 'e1');
    const store = createMemoryLocalStore({
      tables: {
        sites: [localSite],
        events: [localEvent, syncEvent('e2', 's1')],
        participations: [localParticipation, syncParticipation('p2', 'e2')],
      },
      outbox: [
        outboxEntry(1, siteChange('s1', T1)),
        outboxEntry(2, diveChange('e1', 's1', T1), { kind: 'failed', code: 'not-found' }),
        outboxEntry(3, diveDeleteChange('e2', T1)),
      ],
    });

    const counts = await applyPage(
      store,
      syncPage({
        sites: [syncSite('s1', { name: 'Theirs', updatedAt: T2 })],
        events: [syncEvent('e1', 's1', { updatedAt: T2 }), tombstone('e2')],
        participations: [syncParticipation('p1', 'e1', { updatedAt: T2 }), tombstone('p2')],
      }),
    );

    expect(counts).toEqual({ upserted: 0, deleted: 0, held: 5, levelsReplaced: false });
    const { tables, syncState } = store.snapshot();
    expect(tables.sites.get('s1')).toEqual(localSite);
    expect(tables.events.get('e1')).toEqual(localEvent);
    expect(tables.participations.get('p1')).toEqual(localParticipation);
    expect(idsOf(store, 'events')).toEqual(['e1', 'e2']);
    expect(idsOf(store, 'participations')).toEqual(['p1', 'p2']);
    expect(syncState).toEqual({ cursor: 'cursor-end', lastPulledAt: T3 });
  });

  it('leaves the outbox entries of a merged site as they are', async () => {
    const pending = outboxEntry(1, diveChange('e1', 's1', null));
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1'), syncSite('s2')] },
      outbox: [pending],
    });

    await applyPage(store, syncPage({ sites: [siteTombstone('s1', 's2')] }));

    expect(store.snapshot().outbox).toEqual([pending]);
  });
});

describe('applyPage and the outbox', () => {
  it('keeps a held site the server deleted, and counts it held', async () => {
    const local = syncSite('s1', { name: 'Mine' });
    const store = createMemoryLocalStore({
      tables: { sites: [local] },
      outbox: [outboxEntry(1, siteChange('s1', T1, { name: 'Mine' }))],
    });

    const counts = await applyPage(store, syncPage({ sites: [siteTombstone('s1')] }));

    expect(counts).toEqual({ upserted: 0, deleted: 0, held: 1, levelsReplaced: false });
    expect(store.snapshot().tables.sites.get('s1')).toEqual(local);
  });

  it('holds both rows of a held dive and writes the rest of the page', async () => {
    const localEvent = syncEvent('e1', 's1');
    const localParticipation = syncParticipation('p1', 'e1', { maxDepthM: 30 });
    const store = createMemoryLocalStore({
      tables: {
        sites: [syncSite('s1')],
        events: [localEvent],
        participations: [localParticipation],
      },
      outbox: [outboxEntry(1, diveChange('e1', 's1', T1))],
    });

    const counts = await applyPage(
      store,
      syncPage({
        sites: [syncSite('s1', { name: 'Renamed', updatedAt: T2 })],
        events: [syncEvent('e1', 's1', { updatedAt: T2 }), syncEvent('e2', 's1')],
        participations: [
          syncParticipation('p1', 'e1', { updatedAt: T2 }),
          syncParticipation('p2', 'e2'),
        ],
      }),
    );

    expect(counts).toEqual({ upserted: 3, deleted: 0, held: 2, levelsReplaced: false });
    const { tables } = store.snapshot();
    expect(tables.sites.get('s1')?.name).toBe('Renamed');
    expect(tables.events.get('e1')).toEqual(localEvent);
    expect(tables.participations.get('p1')).toEqual(localParticipation);
    expect(idsOf(store, 'events')).toEqual(['e1', 'e2']);
  });

  it('matches a participation tombstone to its held dive through the local row', async () => {
    const store = createMemoryLocalStore({
      tables: { events: [syncEvent('e1', 's1')], participations: [syncParticipation('p1', 'e1')] },
      outbox: [outboxEntry(1, diveDeleteChange('e1', T1))],
    });

    const counts = await applyPage(
      store,
      syncPage({ participations: [tombstone('p1'), tombstone('p-unknown')] }),
    );

    expect(counts).toEqual({ upserted: 0, deleted: 1, held: 1, levelsReplaced: false });
    expect(idsOf(store, 'participations')).toEqual(['p1']);
  });

  it('moves the local dives of a held site merged on the server, and keeps the site', async () => {
    const local = syncSite('s1', { name: 'Mine' });
    const siteEdit = outboxEntry(1, siteChange('s1', T1, { name: 'Mine' }));
    const dive = outboxEntry(2, diveChange('e2', 's1', null));
    const store = createMemoryLocalStore({
      tables: { sites: [local, syncSite('s2')], events: [syncEvent('e1', 's1')] },
      outbox: [siteEdit, dive],
    });

    const counts = await applyPage(store, syncPage({ sites: [siteTombstone('s1', 's2')] }));

    expect(counts.held).toBe(1);
    const { tables, outbox } = store.snapshot();
    expect(tables.sites.get('s1')).toEqual(local);
    expect(tables.events.get('e1')?.siteId).toBe('s2');
    expect(outbox).toEqual([
      { ...siteEdit, serverCopy: { kind: 'site', row: siteTombstone('s1', 's2') } },
      dive,
    ]);
  });

  it('holds the rows of an entry whatever the case of their ids', async () => {
    const upperSite = '0193A1B2-C3D4-7E5F-8A9B-0C1D2E3F4A5B';
    const upperEvent = '0193A1B2-C3D4-7E5F-8A9B-0C1D2E3F4A5C';
    const localSite = syncSite(upperSite, { name: 'Mine' });
    const localParticipation = syncParticipation('p1', upperEvent.toLowerCase());
    const store = createMemoryLocalStore({
      tables: {
        sites: [localSite],
        events: [syncEvent(upperEvent, upperSite)],
        participations: [localParticipation],
      },
      outbox: [
        outboxEntry(1, siteChange(upperSite.toLowerCase(), T1)),
        outboxEntry(2, diveChange(upperEvent, upperSite, T1)),
      ],
    });

    const counts = await applyPage(
      store,
      syncPage({
        sites: [syncSite(upperSite.toLowerCase(), { name: 'Theirs', updatedAt: T2 })],
        events: [tombstone(upperEvent.toLowerCase())],
        participations: [tombstone('P1')],
      }),
    );

    expect(counts).toEqual({ upserted: 0, deleted: 0, held: 3, levelsReplaced: false });
    const { tables } = store.snapshot();
    expect([...tables.sites.values()]).toEqual([localSite]);
    expect(tables.events.size).toBe(1);
    expect([...tables.participations.values()]).toEqual([localParticipation]);
  });
});

describe('applyPage and the server copies of the outbox', () => {
  it('takes the rows it skips into the server copy of their entries, seq and block kept', async () => {
    const blocked = { kind: 'failed' as const, code: 'not-found' as const };
    const store = createMemoryLocalStore({
      tables: {
        sites: [syncSite('s1', { name: 'Mine' })],
        events: [syncEvent('e1', 's1')],
        participations: [syncParticipation('p1', 'e1')],
      },
      outbox: [
        outboxEntry(1, siteChange('s1', T1, { name: 'Mine' }), blocked),
        outboxEntry(2, diveChange('e1', 's1', T1)),
      ],
    });
    const site = syncSite('s1', { name: 'Theirs', updatedAt: T2 });
    const event = syncEvent('e1', 's1', { updatedAt: T2 });
    const participation = syncParticipation('p1', 'e1', { updatedAt: T2, maxDepthM: 40 });

    await applyPage(
      store,
      syncPage({ sites: [site], events: [event], participations: [participation] }),
    );

    expect(store.snapshot().outbox).toEqual([
      outboxEntry(1, siteChange('s1', T1, { name: 'Mine' }), blocked, {
        serverCopy: { kind: 'site', row: site },
      }),
      outboxEntry(2, diveChange('e1', 's1', T1), null, {
        serverCopy: { kind: 'dive', event, participation },
      }),
    ]);
  });

  it('builds the copy of a dive from parts served on two pages, tombstones included', async () => {
    const store = createMemoryLocalStore({
      tables: { events: [syncEvent('e1', 's1')], participations: [syncParticipation('p1', 'e1')] },
      outbox: [outboxEntry(1, diveChange('e1', 's1', null))],
    });
    const event = syncEvent('e1', 's1', { updatedAt: T2 });

    await applyPage(store, syncPage({ events: [event], hasMore: true }));
    expect(store.snapshot().outbox[0]?.serverCopy).toEqual({
      kind: 'dive',
      event,
      participation: null,
    });

    await applyPage(store, syncPage({ participations: [tombstone('p1')] }));
    expect(store.snapshot().outbox[0]?.serverCopy).toEqual({
      kind: 'dive',
      event,
      participation: tombstone('p1'),
    });
  });
});

describe('the participation of a dive created on the device', () => {
  it('makes way for the one the server drew: exactly one participation, the server’s', async () => {
    const store = createMemoryLocalStore({
      tables: {
        sites: [syncSite('s1')],
        events: [syncEvent('e1', 's1')],
        participations: [syncParticipation('p-local', 'e1'), syncParticipation('p-other', 'e2')],
      },
    });
    const served = syncParticipation('p-server', 'e1', { updatedAt: T2 });

    const counts = await applyPage(
      store,
      syncPage({ events: [syncEvent('e1', 's1', { updatedAt: T2 })], participations: [served] }),
    );

    expect(counts.upserted).toBe(2);
    const { tables } = store.snapshot();
    expect(idsOf(store, 'participations')).toEqual(['p-other', 'p-server']);
    expect(tables.participations.get('p-server')).toEqual(served);
    // Another event's participation is left as it was.
    expect(tables.participations.get('p-other')).toEqual(syncParticipation('p-other', 'e2'));
  });

  it('matches the event and the ids without case', async () => {
    const store = createMemoryLocalStore({
      tables: {
        events: [syncEvent('E1', 's1')],
        participations: [syncParticipation('P-LOCAL', 'E1')],
      },
    });
    const served = syncParticipation('p-server', 'e1');

    await applyPage(store, syncPage({ participations: [served] }));
    await applyPage(store, syncPage({ participations: [{ ...served, id: 'P-SERVER' }] }));

    expect(idsOf(store, 'participations')).toEqual(['p-server']);
    expect(store.snapshot().tables.participations.get('p-server')?.id).toBe('P-SERVER');
  });

  it('keeps the local participation while the outbox holds the dive', async () => {
    const store = createMemoryLocalStore({
      tables: {
        events: [syncEvent('e1', 's1')],
        participations: [syncParticipation('p-local', 'e1')],
      },
      outbox: [outboxEntry(1, diveChange('e1', 's1', null))],
    });

    const counts = await applyPage(
      store,
      syncPage({ participations: [syncParticipation('p-server', 'e1')] }),
    );

    expect(counts.held).toBe(1);
    expect(idsOf(store, 'participations')).toEqual(['p-local']);
  });

  it('goes with its event when the server deleted the dive', async () => {
    const store = createMemoryLocalStore({
      tables: {
        events: [syncEvent('e1', 's1')],
        participations: [syncParticipation('p-local', 'e1')],
      },
    });

    await applyPage(
      store,
      syncPage({ events: [tombstone('e1')], participations: [tombstone('p-server')] }),
    );

    expect(idsOf(store, 'events')).toEqual([]);
    expect(idsOf(store, 'participations')).toEqual([]);
  });
});

describe('a site deleted on the server', () => {
  const localTables = { sites: [syncSite('s1')], events: [syncEvent('e1', 's1')] };

  it('stays while the outbox holds a dive that names it', async () => {
    const store = createMemoryLocalStore({
      tables: localTables,
      outbox: [outboxEntry(1, diveChange('e1', 'S1', null))],
    });

    const counts = await applyPage(store, syncPage({ sites: [siteTombstone('s1')] }));

    expect(counts).toMatchObject({ held: 1, deleted: 0 });
    expect(idsOf(store, 'sites')).toEqual(['s1']);
  });

  it('goes when it was merged, the held dive moved to its target', async () => {
    const store = createMemoryLocalStore({
      tables: { ...localTables, sites: [syncSite('s1'), syncSite('s2')] },
      outbox: [outboxEntry(1, diveChange('e1', 's1', null))],
    });

    await applyPage(store, syncPage({ sites: [siteTombstone('s1', 's2')] }));

    expect(idsOf(store, 'sites')).toEqual(['s2']);
    expect(store.snapshot().tables.events.get('e1')?.siteId).toBe('s2');
  });
});
