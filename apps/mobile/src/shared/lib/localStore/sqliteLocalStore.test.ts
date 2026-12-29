// The same scenarios on the store in memory, on which the protocol is tested (Vitest,
// packages/client), and on the SQL one: they must answer alike.
import {
  dismissSiteMerge,
  abandonLocalWrite,
  applyPage,
  fullResync,
  INITIAL_SYNC_STATE,
  pushOutbox,
  recordDiveDelete,
  recordDiveWrite,
  recordSiteWrite,
  type LocalStore,
  type LocalStoreTransaction,
  type OutboxWrite,
} from '@e-deep/client/sync';
import {
  createMemoryLocalStore,
  diveChange,
  outboxEntry,
  scriptedSyncApi,
  siteChange,
  siteTombstone,
  syncBuddy,
  syncEvent,
  syncLevel,
  syncPage,
  syncParticipation,
  syncPushAnswer,
  syncSite,
  T1,
  T2,
  T3,
  tombstone,
} from '@e-deep/client/testing';
import type { SyncChange } from '@e-deep/shared';

import { migrateDatabase } from '../db/migrations';
import { MalformedLocalRowError } from './rows';
import { createSqliteLocalStore } from './sqliteLocalStore';
import { openNodeConnection } from './testing/nodeConnection';

const UPPER = '0193A1B2-C3D4-7E5F-8A9B-0C1D2E3F4A5B';
const LOWER = UPPER.toLowerCase();

let connection: ReturnType<typeof openNodeConnection>;
/** What dates the entries. */
let clock: number | null;
beforeEach(async () => {
  clock = null;
  connection = openNodeConnection();
  await migrateDatabase(connection);
});
afterEach(() => {
  connection.close();
});

/** What `putOutbox` takes for `change`. */
function writeOf(change: SyncChange): OutboxWrite {
  const { seq: _seq, blocked: _blocked, ...write } = outboxEntry(0, change);
  return write;
}

const byId = <R extends { id: string }>(rows: R[]): R[] =>
  rows.sort((left, right) => (left.id < right.id ? -1 : 1));

/** Everything the port lets read, rows without an order sorted by id. */
function contentOf(store: LocalStore) {
  return store.transaction(async (tx) => {
    const rowsOf = async (table: Parameters<LocalStoreTransaction['listIds']>[0]) => {
      const rows = [];
      for (const id of await tx.listIds(table)) {
        const row = await tx.read(table, id);
        if (row !== null) rows.push(row);
      }
      return byId(rows);
    };
    return {
      sites: await rowsOf('sites'),
      buddies: await rowsOf('buddies'),
      events: await rowsOf('events'),
      participations: await rowsOf('participations'),
      syncState: await tx.readSyncState(),
      outbox: await tx.listOutbox(),
      drafts: byId(await tx.listConflictDrafts()),
      siteMerges: await tx.listSiteMerges(),
    };
  });
}

describe.each([
  ['memory', () => createMemoryLocalStore({}, () => clock)],
  ['SQLite', () => createSqliteLocalStore(connection, () => clock)],
])('LocalStore (%s)', (_name, createStore) => {
  let store: LocalStore;
  beforeEach(() => {
    store = createStore();
  });

  it('starts empty, in the initial state', async () => {
    expect(await contentOf(store)).toEqual({
      sites: [],
      buddies: [],
      events: [],
      participations: [],
      syncState: INITIAL_SYNC_STATE,
      outbox: [],
      drafts: [],
      siteMerges: [],
    });
  });

  it('dates each write, and keeps the date in the draft of a conflict', async () => {
    const write = writeOf(diveChange('e1', 's1', T1));
    const { api } = scriptedSyncApi({
      pushes: [
        syncPushAnswer([{ status: 'rejected', id: 'e1', reason: 'conflict', current: null }]),
      ],
    });
    clock = 1000;
    await store.transaction((tx) => tx.putOutbox(write));
    clock = 2000;
    const seq = await store.transaction((tx) => tx.putOutbox(write));
    await store.transaction((tx) => tx.markOutboxSent('e1', seq));
    expect((await contentOf(store)).outbox).toMatchObject([{ writtenAt: 2000 }]);

    clock = 3000;
    await pushOutbox({ api, store, lastPulledAt: T1 });
    expect((await contentOf(store)).drafts).toMatchObject([{ writtenAt: 2000 }]);
  });

  it('gives back each record as it was written, and replaces it', async () => {
    const site = syncSite('s1', { name: "L'Épave « 2 » 🐟", latitude: 42.5, longitude: -8 });
    const event = syncEvent('e1', 's1', { diveCenter: null });
    const participation = syncParticipation('p1', 'e1', {
      notes: 'a\n"b"',
      buddyIds: ['b2', 'b1'],
      observations: [{ label: 'Mérou', count: 2 }],
    });

    const read = await store.transaction(async (tx) => {
      await tx.upsert('sites', syncSite('s1'));
      await tx.upsert('sites', site);
      await tx.upsert('buddies', syncBuddy('b1'));
      await tx.upsert('events', event);
      await tx.upsert('participations', participation);
      return [
        await tx.read('sites', 's1'),
        await tx.read('buddies', 'b1'),
        await tx.read('events', 'e1'),
        await tx.read('participations', 'p1'),
        await tx.readParticipationOf('e1'),
        await tx.read('sites', 's9'),
        await tx.readParticipationOf('e9'),
      ];
    });

    expect(read).toEqual([site, syncBuddy('b1'), event, participation, participation, null, null]);
  });

  it('commits a transaction that resolves and drops one that rejects', async () => {
    const failure = new Error('boom');
    await store.transaction((tx) => tx.upsert('sites', syncSite('s1')));
    const before = await contentOf(store);

    await expect(
      store.transaction(async (tx) => {
        await tx.upsert('sites', syncSite('s2'));
        await tx.delete('sites', 's1');
        await tx.writeSyncState({ cursor: 'c1', lastPulledAt: T3 });
        await tx.putOutbox(writeOf(siteChange('s2', null)));
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(await contentOf(store)).toEqual(before);
  });

  it('refuses a handle used after its transaction ended', async () => {
    const [leaked] = await store.transaction((tx) => Promise.resolve([tx]));

    await expect(leaked?.upsert('sites', syncSite('s1'))).rejects.toThrow(
      'The transaction has ended.',
    );
    expect((await contentOf(store)).sites).toEqual([]);
  });

  it('cascades a deleted event to its participation, a deleted buddy to the teams', async () => {
    await store.transaction(async (tx) => {
      await tx.upsert('events', syncEvent('e1', 's1'));
      await tx.upsert('participations', syncParticipation('p1', 'E1', { buddyIds: ['b1'] }));
      await tx.upsert('events', syncEvent('e2', 's1'));
      await tx.upsert('participations', syncParticipation('p2', 'e2', { buddyIds: ['B1', 'b2'] }));
      await tx.upsert('buddies', syncBuddy('b1'));
      await tx.delete('events', 'e1');
      await tx.delete('buddies', 'b1');
      await tx.delete('sites', 'unknown');
    });

    const { events, buddies, participations } = await contentOf(store);
    expect(events.map(({ id }) => id)).toEqual(['e2']);
    expect(buddies).toEqual([]);
    expect(participations).toEqual([syncParticipation('p2', 'e2', { buddyIds: ['b2'] })]);
  });

  it('stamps a site alone, and an event with its participation', async () => {
    await store.transaction(async (tx) => {
      for (const id of ['1', '2']) {
        await tx.upsert('sites', syncSite(`s${id}`));
        await tx.upsert('events', syncEvent(`e${id}`, 's1'));
        await tx.upsert('participations', syncParticipation(`p${id}`, `e${id}`));
      }
      await tx.stampUpdatedAt('sites', 'S1', T2);
      await tx.stampUpdatedAt('events', 'E2', T3);
      await tx.stampUpdatedAt('events', 'e9', T3);
    });

    const { sites, events, participations } = await contentOf(store);
    expect(sites.map(({ updatedAt }) => updatedAt)).toEqual([T2, T1]);
    expect(events.map(({ updatedAt }) => updatedAt)).toEqual([T1, T3]);
    expect(participations.map(({ updatedAt }) => updatedAt)).toEqual([T1, T3]);
  });

  it('finds everything whatever the case of the id, and keeps the case of the rows', async () => {
    const read = await store.transaction(async (tx) => {
      await tx.upsert('sites', syncSite('S1'));
      await tx.upsert('events', syncEvent(UPPER, 'S1'));
      await tx.repointEvents('s1', 'S2');
      await tx.putOutbox(writeOf(siteChange(UPPER, T1)));
      await tx.putConflictDraft({
        id: LOWER,
        change: siteChange('s1', T1),
        reason: 'conflict',
        writtenAt: null,
        current: { kind: 'site', row: siteTombstone('s1') },
      });
      await tx.removeConflictDraft(UPPER);
      return {
        site: await tx.read('sites', 's1'),
        event: await tx.read('events', LOWER),
        eventIds: await tx.listIds('events'),
        entry: await tx.readOutbox(UPPER),
        drafts: await tx.listConflictDrafts(),
      };
    });

    expect(read.site?.id).toBe('S1');
    expect(read.event).toEqual(syncEvent(UPPER, 'S2'));
    expect(read.eventIds).toEqual([UPPER]);
    expect(read.entry?.id).toBe(LOWER);
    expect(read.drafts).toEqual([]);
  });

  it('draws a new seq for every outbox write, never one already given', async () => {
    const seqs = await store.transaction(async (tx) => {
      const first = await tx.putOutbox(writeOf(siteChange('s1', null)));
      await tx.markOutboxBlocked('s1', first, { kind: 'too-large' });
      const second = await tx.putOutbox({ ...writeOf(siteChange('s1', null)), sent: true });
      const removed = [await tx.removeOutbox('s1', first), await tx.removeOutbox('s1', second)];
      const third = await tx.putOutbox(writeOf(siteChange('s1', null)));
      return { first, second, removed, third };
    });

    expect(seqs.removed).toEqual([false, true]);
    expect(seqs.second).toBeGreaterThan(seqs.first);
    expect(seqs.third).toBeGreaterThan(seqs.second);
    expect((await contentOf(store)).outbox).toEqual([
      outboxEntry(seqs.third, siteChange('s1', null)),
    ]);
  });

  it('marks an entry only while its seq holds, and updates its base and copy whatever it is', async () => {
    const copy = { kind: 'site' as const, row: syncSite('s2', { updatedAt: T2 }) };
    const marked = await store.transaction(async (tx) => {
      const one = await tx.putOutbox(writeOf(siteChange('s1', T1)));
      const two = await tx.putOutbox(writeOf(siteChange('s2', T1)));
      const results = [
        await tx.markOutboxSent('S1', one),
        await tx.markOutboxSent('s2', one),
        await tx.markOutboxBlocked('s1', one, { kind: 'failed', code: 'invalid-reference' }),
        await tx.markOutboxBlocked('s1', two, { kind: 'too-large' }),
      ];
      await tx.updateOutboxBase('S2', T2);
      await tx.updateOutboxServerCopy('S2', copy);
      await tx.updateOutboxBase('s9', T2);
      await tx.updateOutboxServerCopy('s9', null);
      return { results, one, two };
    });

    expect(marked.results).toEqual([true, false, true, false]);
    expect((await contentOf(store)).outbox).toEqual([
      outboxEntry(
        marked.one,
        siteChange('s1', T1),
        { kind: 'failed', code: 'invalid-reference' },
        { sent: true },
      ),
      outboxEntry(marked.two, siteChange('s2', T2), null, { serverCopy: copy }),
    ]);
  });
});

describe('the protocol on both stores', () => {
  /** Runs `scenario` on each store and expects the same content; returns it. */
  async function sameOnBoth(scenario: (store: LocalStore) => Promise<unknown>) {
    const memory = createMemoryLocalStore();
    const sqlite = createSqliteLocalStore(connection, () => null);
    const outcomes = [await scenario(memory), await scenario(sqlite)];
    expect(outcomes[1]).toEqual(outcomes[0]);
    const content = await contentOf(sqlite);
    expect(content).toEqual(await contentOf(memory));
    return content;
  }

  const firstPage = syncPage({
    sites: [syncSite('s1'), syncSite('s2')],
    buddies: [syncBuddy('b1')],
    events: [syncEvent('e1', 's1'), syncEvent('e2', 's2')],
    participations: [
      syncParticipation('p1', 'e1', { buddyIds: ['b1'] }),
      syncParticipation('p2', 'e2'),
    ],
    levels: [syncLevel('n1')],
  });

  it('applies pages: live rows, tombstones, a merged site, the retained state', async () => {
    const content = await sameOnBoth(async (store) => [
      await applyPage(store, firstPage),
      await applyPage(store, firstPage),
      await applyPage(
        store,
        syncPage({
          buddies: [tombstone('b1')],
          events: [tombstone('e2')],
          sites: [siteTombstone('s1', 's2')],
          nextCursor: 'cursor-2',
        }),
      ),
    ]);

    expect(content.events).toEqual([syncEvent('e1', 's2')]);
    expect(content.participations).toEqual([syncParticipation('p1', 'e1')]);
    expect(content.syncState).toEqual({ cursor: 'cursor-2', lastPulledAt: T3 });
    expect(content.siteMerges).toEqual([{ id: 's1', name: syncSite('s1').name, intoId: 's2' }]);
  });

  it('tells the merges in their order, a chain by its end, until they are read', async () => {
    const { siteMerges } = await sameOnBoth(async (store) => {
      const sites = ['s1', 's2', 's3', 's4'].map((id) => syncSite(id));
      await applyPage(store, syncPage({ sites }));
      await applyPage(store, syncPage({ sites: [siteTombstone('s2', 's3')] }));
      await applyPage(store, syncPage({ sites: [siteTombstone('s1', 's3')] }));
      await applyPage(store, syncPage({ sites: [siteTombstone('s3', 's4')] }));
      await dismissSiteMerge(store, 'S1');
    });

    expect(siteMerges.map(({ id, intoId }) => [id, intoId])).toEqual([
      ['s2', 's4'],
      ['s3', 's4'],
    ]);
  });

  it('records local writes, pushes them, and settles each result', async () => {
    const dive = diveChange('e1', 's1', T1);
    const site = siteChange('s2', T1, { name: 'Renamed' });
    if (dive.kind !== 'dive' || site.kind !== 'site') throw new Error('Unexpected fixtures.');

    const content = await sameOnBoth(async (store) => {
      await applyPage(store, firstPage);
      await store.transaction(async (tx) => {
        await recordDiveWrite(tx, dive.record, T1);
        await recordSiteWrite(tx, site.record, T1);
        await recordDiveDelete(tx, 'e2', T1);
      });
      // Held by the outbox: only the server copies take these rows.
      await applyPage(
        store,
        syncPage({
          sites: [syncSite('s2', { updatedAt: T2 })],
          events: [syncEvent('e1', 's2', { updatedAt: T2 })],
        }),
      );
      const current = {
        kind: 'dive' as const,
        event: syncEvent('e1', 's2', { updatedAt: T3 }),
        participation: syncParticipation('p1', 'e1', { updatedAt: T3 }),
      };
      const { api, pushes } = scriptedSyncApi({
        pushes: [
          ({ changes }) =>
            syncPushAnswer(
              changes.map((change) => {
                if (change.kind === 'dive') {
                  return {
                    status: 'rejected',
                    id: 'e1',
                    reason: 'conflict',
                    writtenAt: null,
                    current,
                  };
                }
                return change.kind === 'site'
                  ? { status: 'applied', id: 's2', updatedAt: T3 }
                  : { status: 'failed', id: 'e2', code: 'invalid-reference' };
              }),
            ),
        ],
      });
      return { summary: await pushOutbox({ api, store, lastPulledAt: T3 }), pushes };
    });

    expect(content.drafts).toEqual([expect.objectContaining({ id: 'e1', reason: 'conflict' })]);
    expect(content.outbox).toEqual([
      expect.objectContaining({ id: 'e2', blocked: { kind: 'failed', code: 'invalid-reference' } }),
    ]);
  });

  it('abandons a local write, and runs a full resync over rows the server lost', async () => {
    const site = siteChange('s1', T1, { name: 'Renamed' });
    if (site.kind !== 'site') throw new Error('Unexpected fixture.');

    const content = await sameOnBoth(async (store) => {
      await applyPage(store, firstPage);
      await store.transaction(async (tx) => {
        await recordSiteWrite(tx, site.record, T1);
        await tx.upsert('sites', syncSite('s1', { name: 'Renamed' }));
      });
      await store.transaction((tx) => abandonLocalWrite(tx, 's1'));
      const { api } = scriptedSyncApi({
        pulls: [
          syncPage({
            sites: [syncSite('s1')],
            events: [syncEvent('e1', 's1')],
            participations: [syncParticipation('p1', 'e1')],
          }),
        ],
      });
      return fullResync({ api, store });
    });

    expect(content.sites).toEqual([syncSite('s1')]);
    expect(content.events.map(({ id }) => id)).toEqual(['e1']);
  });
});

describe('the SQL columns', () => {
  it('orders the dives by their instant, whatever their offset', async () => {
    const store = createSqliteLocalStore(connection);
    await store.transaction(async (tx) => {
      await tx.upsert('events', syncEvent('e1', 's1', { startedAt: '2026-04-09T10:05:00+02:00' }));
      await tx.upsert('events', syncEvent('e2', 's1', { startedAt: '2026-04-09T09:00:00Z' }));
      await tx.upsert('events', syncEvent('e3', 's1', { startedAt: '2026-04-09T09:30:00+04:00' }));
    });

    const rows = await connection.getAllAsync(
      'SELECT id_key, started_at_utc FROM events ORDER BY started_at_utc, id_key',
      [],
    );

    expect(rows).toEqual([
      { id_key: 'e3', started_at_utc: '2026-04-09T05:30:00.000Z' },
      { id_key: 'e1', started_at_utc: '2026-04-09T08:05:00.000Z' },
      { id_key: 'e2', started_at_utc: '2026-04-09T09:00:00.000Z' },
    ]);
  });

  it('replaces the whole list of levels, in order', async () => {
    const store = createSqliteLocalStore(connection);
    await store.transaction((tx) => tx.replaceLevels([syncLevel('n1'), syncLevel('n2')]));
    await store.transaction((tx) => tx.replaceLevels([syncLevel('n3'), syncLevel('n1')]));

    expect(await connection.getAllAsync('SELECT * FROM levels ORDER BY position', [])).toEqual([
      { position: 0, record: JSON.stringify(syncLevel('n3')) },
      { position: 1, record: JSON.stringify(syncLevel('n1')) },
    ]);
  });

  it.each(['{"name":"secret"}', 'secret, not JSON'])(
    'fails without quoting a malformed row (%s)',
    async (record) => {
      const store = createSqliteLocalStore(connection);
      await connection.runAsync('INSERT INTO sites (id_key, record) VALUES (?, ?)', ['s1', record]);

      const error: unknown = await store
        .transaction((tx) => tx.read('sites', 's1'))
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(MalformedLocalRowError);
      expect(error).not.toHaveProperty('message', expect.stringContaining('secret'));
    },
  );
});
