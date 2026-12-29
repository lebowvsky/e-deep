import type { SyncDiveWrite } from '@e-deep/shared';
import { describe, expect, it } from 'vitest';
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
  syncBuddy,
  syncDiveBuddy,
  syncDiveWrite,
  syncEvent,
  syncParticipation,
  syncPushAnswer,
  syncSite,
} from '../testing/sync/syncFixtures';
import {
  abandonDiveLocally,
  deleteDiveLocally,
  saveDiveLocally,
  type LocalDiveContext,
} from './localWrites';
import { INITIAL_SYNC_STATE } from './cursor';
import type { LocalStore, OutboxServerCopy } from './localStore';
import { pushOutbox } from './push';
import { UNKNOWN_SERVER_COPY } from './serverCopy';
import { NEVER_SERVED } from './syncInstants';

const CONTEXT: LocalDiveContext = {
  participationId: 'p-local',
  diverLevelId: 'level-n2',
  levelIdOf: (code) => (code === 'N3' ? 'level-n3' : null),
  levelCodeOf: (id) => (id === 'level-n3' ? 'N3' : null),
};
const NEW_BUDDY = { ...syncDiveBuddy('b-new'), firstName: 'Inès', isNew: true };

/** A new dive at a new site, with a new buddy. */
const newDive = (id = 'e-new', overrides: Partial<SyncDiveWrite> = {}): SyncDiveWrite =>
  syncDiveWrite(id, 's-new', null, {
    site: { id: 's-new', name: 'Sec de l’Aigle', isNew: true },
    buddies: [NEW_BUDDY],
    ...overrides,
  });
const servedDive = () => ({
  tables: {
    sites: [syncSite('s1')],
    buddies: [syncBuddy('b1')],
    events: [syncEvent('e1', 's1', { updatedAt: T1 })],
    participations: [
      syncParticipation('p1', 'e1', { updatedAt: T2, certificationLevelId: 'level-n1' }),
    ],
  },
});

describe('saveDiveLocally', () => {
  it('writes a new dive, its new site and buddy, and one entry that sends them all', async () => {
    const store = createMemoryLocalStore();
    await saveDiveLocally(store, newDive(), CONTEXT);

    const { tables, outbox } = store.snapshot();
    expect(tables.sites.get('s-new')).toMatchObject({
      name: 'Sec de l’Aigle',
      createdVia: 'quick',
      updatedAt: NEVER_SERVED,
    });
    expect(tables.buddies.get('b-new')).toMatchObject({ firstName: 'Inès' });
    expect(tables.events.get('e-new')).toMatchObject({ siteId: 's-new' });
    expect(tables.participations.get('p-local')).toMatchObject({
      eventId: 'e-new',
      certificationLevelId: 'level-n2',
      buddyIds: ['b-new'],
      maxDepthM: 18.5,
    });
    expect(outbox).toEqual([outboxEntry(1, { kind: 'dive', record: newDive() })]);
  });

  it('writes nothing at all when one write fails', async () => {
    const store = createMemoryLocalStore();
    const failing: typeof store = {
      ...store,
      transaction: (work) =>
        store.transaction((tx) =>
          work({
            ...tx,
            upsert: (table, record) =>
              table === 'participations'
                ? Promise.reject(new Error('disk full'))
                : tx.upsert(table, record),
          }),
        ),
    };

    await expect(saveDiveLocally(failing, newDive(), CONTEXT)).rejects.toThrow('disk full');
    const { tables, outbox } = store.snapshot();
    expect(outbox).toEqual([]);
    expect([tables.sites.size, tables.buddies.size, tables.events.size]).toEqual([0, 0, 0]);
  });

  it('sends a contact as new with every dive until the server has served it', async () => {
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1')], buddies: [syncBuddy('b1')] },
    });
    await saveDiveLocally(store, newDive('e1'), CONTEXT);
    // Chosen in the form as known contacts, which they are on the device only.
    const known = { ...NEW_BUDDY, isNew: false };
    const site = { id: 's-new', name: 'Sec de l’Aigle', isNew: false };
    await saveDiveLocally(store, newDive('e2', { site, buddies: [known] }), CONTEXT);
    // A site the server knows, whatever the form says of it.
    const wrong = { id: 's1', name: 'Site s1', isNew: true };
    await saveDiveLocally(
      store,
      syncDiveWrite('e3', 's1', null, { site: wrong, buddies: [syncDiveBuddy('b1')] }),
      CONTEXT,
    );

    const isNew = store
      .snapshot()
      .outbox.map(({ change }) =>
        change.kind === 'dive'
          ? [change.record.site.isNew, ...change.record.buddies.map((buddy) => buddy.isNew)]
          : [],
      );
    expect(isNew).toEqual([
      [true, true],
      [true, true],
      [false, false],
    ]);
  });

  it('sends the level of a contact not served yet with every dive that names it', async () => {
    const store = createMemoryLocalStore({
      tables: { buddies: [syncBuddy('b1', { certificationLevelId: 'level-n3' })] },
    });
    const first = { ...NEW_BUDDY, levelCode: 'N3' };
    await saveDiveLocally(store, newDive('e1', { buddies: [first] }), CONTEXT);
    // Its level is left as it is, and the first dive never leaves the device.
    const team = [{ ...NEW_BUDDY, levelCode: null }, syncDiveBuddy('b1')];
    await saveDiveLocally(store, newDive('e2', { buddies: team }), CONTEXT);
    await deleteDiveLocally(store, 'e1');

    const { outbox } = store.snapshot();
    expect(outbox).toHaveLength(1);
    // One the server knows keeps the level it has there.
    expect(outbox[0]?.change).toMatchObject({
      record: {
        buddies: [
          { id: 'b-new', levelCode: 'N3' },
          { id: 'b1', levelCode: null },
        ],
      },
    });
  });

  it('edits a dive on its base, and keeps what the write does not tell', async () => {
    const store = createMemoryLocalStore(servedDive());
    const levelled = { ...syncDiveBuddy('b1'), levelCode: 'N3' };
    const edit = syncDiveWrite('e1', 's1', T2, { buddies: [levelled] });
    await saveDiveLocally(store, edit, CONTEXT);

    const { tables, outbox } = store.snapshot();
    expect(outbox[0]?.change).toEqual({ kind: 'dive', record: edit });
    // The server's version, to come back to.
    expect(outbox[0]?.serverCopy).toMatchObject({
      kind: 'dive',
      participation: { id: 'p1', buddyIds: [] },
    });
    expect(tables.participations.get('p1')).toMatchObject({
      certificationLevelId: 'level-n1',
      buddyIds: ['b1'],
      updatedAt: T2,
    });
    expect(tables.buddies.get('b1')).toMatchObject({
      certificationLevelId: 'level-n3',
      updatedAt: T1,
    });
  });

  it('builds an edit begun before the creation was sent on what the server answered', async () => {
    const store = createMemoryLocalStore();
    await saveDiveLocally(store, newDive(), CONTEXT);
    const { api } = scriptedSyncApi({
      pushes: [syncPushAnswer([{ status: 'applied', id: 'e-new', updatedAt: T3 }])],
    });
    await pushOutbox({ api, store, lastPulledAt: T1 });
    expect(store.snapshot().outbox).toEqual([]);

    await saveDiveLocally(store, newDive('e-new', { baseUpdatedAt: NEVER_SERVED }), CONTEXT);
    expect(store.snapshot().outbox[0]?.change).toMatchObject({ record: { baseUpdatedAt: T3 } });
  });
});

describe('deleteDiveLocally', () => {
  it('removes the rows at once and sends the deletion on the latest base', async () => {
    const store = createMemoryLocalStore(servedDive());
    await deleteDiveLocally(store, 'E1');

    const { tables, outbox } = store.snapshot();
    expect([tables.events.size, tables.participations.size]).toEqual([0, 0]);
    expect(tables.sites.size).toBe(1);
    expect(outbox.map(({ change }) => change)).toEqual([diveDeleteChange('e1', T2)]);
    expect(outbox[0]?.serverCopy).toMatchObject({ kind: 'dive', event: { id: 'e1' } });
  });

  it('does nothing for a dive already gone', async () => {
    const store = createMemoryLocalStore();
    await deleteDiveLocally(store, 'e1');
    expect(store.snapshot().outbox).toEqual([]);
  });

  it('leaves no trace of a dive never sent, nor of the contacts it alone had brought', async () => {
    const store = createMemoryLocalStore();
    await saveDiveLocally(store, newDive('e1'), CONTEXT);
    const other = { ...syncDiveBuddy('b-other'), isNew: true };
    await saveDiveLocally(store, newDive('e2', { buddies: [NEW_BUDDY, other] }), {
      ...CONTEXT,
      participationId: 'p-local-2',
    });

    await deleteDiveLocally(store, 'e2');
    expect([...store.snapshot().tables.buddies.keys()]).toEqual(['b-new']);
    expect([...store.snapshot().tables.sites.keys()]).toEqual(['s-new']);

    await deleteDiveLocally(store, 'e1');
    const { tables, outbox } = store.snapshot();
    expect(outbox).toEqual([]);
    expect([tables.sites.size, tables.buddies.size, tables.events.size]).toEqual([0, 0, 0]);
  });

  it('keeps a new site the diver has edited since: it has its own entry', async () => {
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s-new', { updatedAt: NEVER_SERVED })] },
      outbox: [outboxEntry(1, siteChange('s-new', null))],
    });
    await saveDiveLocally(store, newDive(), CONTEXT);
    await deleteDiveLocally(store, 'e-new');
    expect(store.snapshot().tables.sites.has('s-new')).toBe(true);
  });

  it('deletes on the server a creation that may have reached it', async () => {
    const store = createMemoryLocalStore({
      tables: {
        events: [syncEvent('e1', 's1', { updatedAt: NEVER_SERVED })],
        participations: [syncParticipation('p1', 'e1', { updatedAt: NEVER_SERVED })],
      },
      outbox: [outboxEntry(1, diveChange('e1', 's1', null), null, { sent: true })],
    });
    await deleteDiveLocally(store, 'e1');
    expect(store.snapshot().outbox).toMatchObject([{ id: 'e1', deleteAfterCreation: true }]);
    expect(store.snapshot().tables.events.size).toBe(0);
  });

  it('drops the refused version kept for the same dive', async () => {
    const store = createMemoryLocalStore({
      ...servedDive(),
      conflictDrafts: [
        {
          id: 'e1',
          change: diveChange('e1', 's1', T1),
          reason: 'conflict',
          writtenAt: null,
          current: null,
        },
      ],
    });
    await deleteDiveLocally(store, 'e1');
    expect(store.snapshot().conflictDrafts.size).toBe(0);
  });
});

describe('abandonDiveLocally', () => {
  /** The served dive, moved to a new site with a new buddy, then refused. */
  async function refusedEdit() {
    const store = createMemoryLocalStore(servedDive());
    await saveDiveLocally(store, newDive('e1', { baseUpdatedAt: T2 }), CONTEXT);
    const seq = store.snapshot().outbox[0]?.seq ?? 0;
    await store.transaction((tx) =>
      tx.markOutboxBlocked('e1', seq, { kind: 'failed', code: 'invalid-reference' }),
    );
    return store;
  }

  it('puts the version of the server back, without the contacts of the refused one', async () => {
    const store = await refusedEdit();
    expect(store.snapshot().tables.sites.has('s-new')).toBe(true);

    await expect(abandonDiveLocally(store, 'E1')).resolves.toBe('restored');

    const { tables, outbox } = store.snapshot();
    const before = createMemoryLocalStore(servedDive()).snapshot().tables;
    expect(outbox).toEqual([]);
    expect(tables.events).toEqual(before.events);
    expect(tables.participations).toEqual(before.participations);
    expect([...tables.sites.keys(), ...tables.buddies.keys()]).toEqual(['s1', 'b1']);
  });

  it('leaves alone a version still to be sent, or a dive with none', async () => {
    const store = createMemoryLocalStore(servedDive());
    await expect(abandonDiveLocally(store, 'e1')).resolves.toBe('nothing');

    await saveDiveLocally(store, newDive('e1', { baseUpdatedAt: T2 }), CONTEXT);
    await expect(abandonDiveLocally(store, 'e1')).resolves.toBe('nothing');
    expect(store.snapshot().outbox).toHaveLength(1);
  });

  it('has the level of a buddy served again when the refused version had changed it', async () => {
    const store = createMemoryLocalStore({ ...servedDive(), syncState: SYNCED });
    await refuse(store, withLevel('N3'));

    await expect(abandonDiveLocally(store, 'e1')).resolves.toBe('restored');

    expect(store.snapshot().syncState).toEqual(INITIAL_SYNC_STATE);
  });

  it('says when the version of the server has to be asked for', async () => {
    const store = createMemoryLocalStore({ ...servedDive(), syncState: SYNCED });
    await refuse(store, withLevel(null), UNKNOWN_SERVER_COPY);

    await expect(abandonDiveLocally(store, 'e1')).resolves.toBe('awaiting-sync');

    expect(store.snapshot().syncState).toEqual(INITIAL_SYNC_STATE);
  });
});

const SYNCED = { ...INITIAL_SYNC_STATE, cursor: 'c', lastPulledAt: T1 };

/** The served dive with its known buddy, whose level is changed or not. */
const withLevel = (levelCode: string | null) =>
  syncDiveWrite('e1', 's1', T2, { buddies: [{ ...syncDiveBuddy('b1'), levelCode }] });

async function refuse(store: LocalStore, dive: SyncDiveWrite, serverCopy?: OutboxServerCopy) {
  await saveDiveLocally(store, dive, CONTEXT);
  await store.transaction(async (tx) => {
    const entry = await tx.readOutbox('e1');
    await tx.markOutboxBlocked('e1', entry?.seq ?? 0, {
      kind: 'failed',
      code: 'identifier-conflict',
    });
    if (serverCopy !== undefined) await tx.updateOutboxServerCopy('e1', serverCopy);
  });
}

it('still sends the level given to a buddy when the dive is edited again before the push', async () => {
  const store = createMemoryLocalStore(servedDive());
  await saveDiveLocally(store, withLevel('N3'), CONTEXT);
  await saveDiveLocally(store, withLevel(null), CONTEXT);

  expect(store.snapshot().outbox).toMatchObject([
    { change: { record: { buddies: [{ id: 'b1', levelCode: 'N3' }] } } },
  ]);
});

it('deletes a creation refused after an attempt whose answer was lost', async () => {
  const store = createMemoryLocalStore();
  await saveDiveLocally(store, newDive('e1'), CONTEXT);
  const current = {
    kind: 'dive' as const,
    event: syncEvent('e1', 's-new', { updatedAt: T1 }),
    participation: syncParticipation('p9', 'e1', { updatedAt: T1 }),
  };
  const { api, pushes } = scriptedSyncApi({
    pushes: [
      // Stored by the server, its answer lost.
      new Error('timeout'),
      syncPushAnswer([{ status: 'invalid', id: 'e1', fieldErrors: { x: ['y'] } }]),
      syncPushAnswer([{ status: 'rejected', id: 'e1', reason: 'conflict', current }]),
      syncPushAnswer([{ status: 'applied', id: 'e1', updatedAt: T2 }]),
    ],
  });
  const push = () => pushOutbox({ api, store, lastPulledAt: T1 });
  await expect(push()).rejects.toThrow('timeout');
  await saveDiveLocally(store, newDive('e1', { baseUpdatedAt: NEVER_SERVED }), CONTEXT);
  await push();

  await deleteDiveLocally(store, 'e1');
  await push();

  expect(pushes.at(-1)?.changes).toEqual([diveDeleteChange('e1', T1)]);
  const { outbox, tables } = store.snapshot();
  expect(outbox).toEqual([]);
  expect([tables.events.size, tables.sites.size, tables.buddies.size]).toEqual([0, 0, 0]);
});
