import type { SyncChange, SyncRecord } from '@e-deep/shared';
import { describe, expect, it } from 'vitest';
import { createMemoryLocalStore, type MemoryLocalSeed } from '../testing/sync/memoryLocalStore';
import { scriptedSyncApi } from '../testing/sync/scriptedSyncApi';
import {
  diveChange,
  diveDeleteChange,
  outboxEntry,
  syncBuddy,
  syncDiveBuddy,
  syncEvent,
  syncPage,
  syncParticipation,
  syncPushAnswer,
  syncSite,
  T1,
  T2,
  T3,
} from '../testing/sync/syncFixtures';
import {
  dismissLostChange,
  keepServerVersion,
  reapplyConflictDraft,
  type ConflictLevels,
} from './conflicts';
import { INITIAL_SYNC_STATE } from './cursor';
import type { ConflictDraft } from './localStore';
import { pullAll } from './pull';
import { pushOutbox } from './push';
import type { SyncApi } from './syncApi';
import { NEVER_SERVED } from './syncInstants';

const LEVELS: ConflictLevels = {
  levelIdOf: (code) => (code === 'N3' ? 'level-n3' : null),
  levelCodeOf: () => null,
};
const SEEN = { updatedAt: T2, writtenAt: null, isDeletion: false };
const SYNCED = { ...INITIAL_SYNC_STATE, cursor: 'c', lastPulledAt: T1 };
const event = syncEvent('e1', 's1', { updatedAt: T2 });
const participation = syncParticipation('p1', 'e1', {
  updatedAt: T2,
  maxDepthM: 28,
  certificationLevelId: 'level-n1',
});
const SERVED: SyncRecord = { kind: 'dive', event, participation };

const draftOf = (change: SyncChange, current: SyncRecord | null = SERVED): ConflictDraft => ({
  id: 'e1',
  change,
  reason: 'conflict',
  current,
  writtenAt: null,
});
/** The dive e1 as the server has it since T2, and the version of this device, built on T1. */
const inConflict = (draft: ConflictDraft, seed: MemoryLocalSeed['tables'] = {}) =>
  createMemoryLocalStore({
    tables: {
      sites: [syncSite('s1')],
      buddies: [syncBuddy('b1')],
      events: [event],
      participations: [participation],
      ...seed,
    },
    syncState: SYNCED,
    conflictDrafts: [draft],
  });
const mine = (overrides: Parameters<typeof diveChange>[3] = {}) =>
  diveChange('e1', 's1', T1, overrides);

describe('reapplyConflictDraft', () => {
  it('writes the version of this device over the one the diver saw', async () => {
    const store = inConflict(draftOf(mine({ buddies: [syncDiveBuddy('b1')] })));

    await expect(reapplyConflictDraft(store, 'E1', SEEN, LEVELS)).resolves.toBe('settled');

    const { tables, outbox, conflictDrafts } = store.snapshot();
    expect(tables.participations.get('p1')).toMatchObject({
      maxDepthM: 18.5,
      buddyIds: ['b1'],
      // The diver's own level is not in the change.
      certificationLevelId: 'level-n1',
    });
    expect(outbox).toMatchObject([
      { change: { record: { baseUpdatedAt: T2 } }, serverCopy: { event, participation } },
    ]);
    expect(conflictDrafts.size).toBe(0);
  });

  it('is in conflict again, nothing lost, when the server moved on since', async () => {
    const store = inConflict(draftOf(mine()));
    await reapplyConflictDraft(store, 'e1', SEEN, LEVELS);
    const current = { ...SERVED, event: { ...event, updatedAt: T3 } };
    const { api } = scriptedSyncApi({
      pushes: [syncPushAnswer([{ status: 'rejected', id: 'e1', reason: 'conflict', current }])],
    });
    await pushOutbox({ api, store, lastPulledAt: T1 });

    const { tables, conflictDrafts } = store.snapshot();
    expect(tables.participations.get('p1')).toMatchObject({ maxDepthM: 28 });
    expect(conflictDrafts.get('e1')?.change).toMatchObject({
      record: { participation: { maxDepthM: 18.5 } },
    });
  });

  it('deletes the dive when the version of this device is a deletion', async () => {
    const store = inConflict(draftOf(diveDeleteChange('e1', T1)));

    await expect(
      reapplyConflictDraft(store, 'e1', { ...SEEN, isDeletion: true }, LEVELS),
    ).resolves.toBe('settled');

    const { tables, outbox, conflictDrafts } = store.snapshot();
    expect([tables.events.size, tables.participations.size, conflictDrafts.size]).toEqual([
      0, 0, 0,
    ]);
    expect(outbox).toMatchObject([
      { change: diveDeleteChange('e1', T2), serverCopy: { event, participation } },
    ]);
  });

  it('writes nothing over a version of this device the diver has not seen', async () => {
    const deletion = inConflict(draftOf(diveDeleteChange('e1', T1)));
    const later = inConflict({ ...draftOf(mine()), writtenAt: 2000 });
    for (const store of [deletion, later]) {
      const before = store.snapshot();
      await expect(reapplyConflictDraft(store, 'e1', SEEN, LEVELS)).resolves.toBe('gone');
      await expect(keepServerVersion(store, 'e1', SEEN)).resolves.toBe('gone');
      expect(store.snapshot()).toEqual(before);
    }
  });

  it('writes nothing when the dive was written again, or has left the log', async () => {
    const pending = createMemoryLocalStore({
      tables: { events: [event], participations: [participation] },
      outbox: [outboxEntry(1, mine())],
      conflictDrafts: [draftOf(mine())],
    });
    const deleted = createMemoryLocalStore({ conflictDrafts: [draftOf(mine())] });
    const settled = createMemoryLocalStore({
      tables: { events: [event], participations: [participation] },
    });
    for (const store of [pending, deleted, settled]) {
      const before = store.snapshot();
      await expect(reapplyConflictDraft(store, 'e1', SEEN, LEVELS)).resolves.toBe('gone');
      expect(store.snapshot()).toEqual(before);
    }
  });
});

describe('keepServerVersion', () => {
  it('drops the version of this device, and the contacts it alone had brought', async () => {
    const buddies = [{ ...syncDiveBuddy('b-new'), isNew: true }];
    const store = inConflict(draftOf(mine({ buddies })), {
      buddies: [syncBuddy('b1'), syncBuddy('b-new', { updatedAt: NEVER_SERVED })],
    });

    await expect(keepServerVersion(store, 'E1', SEEN)).resolves.toBe('settled');

    const { tables, outbox, conflictDrafts, syncState } = store.snapshot();
    expect([...tables.buddies.keys()]).toEqual(['b1']);
    expect(tables.participations.get('p1')).toEqual(participation);
    expect([outbox.length, conflictDrafts.size]).toEqual([0, 0]);
    expect(syncState).toEqual(SYNCED);
  });

  it('asks for the version of the server when the push did not give it', async () => {
    const store = inConflict(draftOf(mine(), null));
    await keepServerVersion(store, 'e1', SEEN);
    expect(store.snapshot().syncState).toEqual(INITIAL_SYNC_STATE);
  });

  it('has the full resync it asks for, even when a pull is running', async () => {
    const store = inConflict(draftOf(mine(), null));
    const { api } = scriptedSyncApi({ pulls: [syncPage(), syncPage()] });
    const during: SyncApi = {
      ...api,
      pull: async (request) => {
        await keepServerVersion(store, 'e1', SEEN);
        return api.pull(request);
      },
    };
    await pullAll({ api: during, store });
    expect(store.snapshot().syncState).toEqual(INITIAL_SYNC_STATE);
    await pullAll({ api, store });
    expect(store.snapshot().syncState.cursor).not.toBeNull();
  });

  it('leaves the draft alone while a later write is still to be sent', async () => {
    const store = createMemoryLocalStore({
      outbox: [outboxEntry(1, mine())],
      conflictDrafts: [draftOf(mine())],
    });
    await expect(keepServerVersion(store, 'e1', SEEN)).resolves.toBe('gone');
    expect(store.snapshot().conflictDrafts.size).toBe(1);
  });
});

describe('dismissLostChange', () => {
  const lost = (change: SyncChange): ConflictDraft => ({
    ...draftOf(change, null),
    reason: 'purged',
    writtenAt: 1000,
  });

  it('drops the change the diver was told about, and the contacts it alone had brought', async () => {
    const store = createMemoryLocalStore({
      tables: {
        sites: [syncSite('s1')],
        buddies: [syncBuddy('b-new', { updatedAt: NEVER_SERVED })],
      },
      syncState: SYNCED,
      conflictDrafts: [lost(mine({ buddies: [{ ...syncDiveBuddy('b-new'), isNew: true }] }))],
    });

    await expect(dismissLostChange(store, 'E1', 1000)).resolves.toBe('settled');

    const { tables, conflictDrafts, syncState } = store.snapshot();
    expect([tables.buddies.size, tables.sites.size, conflictDrafts.size]).toEqual([0, 1, 0]);
    expect(syncState).toEqual(SYNCED);
  });

  it('asks for the level of a buddy again, unless the full resync has just brought it', async () => {
    const change = mine({ buddies: [{ ...syncDiveBuddy('b1'), levelCode: 'N3' }] });
    const stateAfter = async (reason: ConflictDraft['reason']) => {
      const store = createMemoryLocalStore({
        tables: { buddies: [syncBuddy('b1')] },
        syncState: SYNCED,
        conflictDrafts: [{ ...lost(change), reason }],
      });
      await dismissLostChange(store, 'e1', 1000);
      return store.snapshot().syncState;
    };
    await expect(stateAfter('stale-restore')).resolves.toEqual(INITIAL_SYNC_STATE);
    await expect(stateAfter('purged')).resolves.toEqual(SYNCED);
  });

  it('has nothing left to tell once a later write has created the dive again', async () => {
    const draftsAfter = async (reason: ConflictDraft['reason']) => {
      const store = createMemoryLocalStore({
        tables: { events: [event], participations: [participation] },
        syncState: SYNCED,
        outbox: [outboxEntry(1, mine())],
        conflictDrafts: [{ ...lost(mine()), reason }],
      });
      const { api } = scriptedSyncApi({
        pushes: [syncPushAnswer([{ status: 'applied', id: 'e1', updatedAt: T3 }])],
      });
      await pushOutbox({ api, store, lastPulledAt: T1 });
      return store.snapshot().conflictDrafts.size;
    };
    await expect(draftsAfter('purged')).resolves.toBe(0);
    // A real conflict stays until the diver chooses.
    await expect(draftsAfter('conflict')).resolves.toBe(1);
  });

  it('leaves another change, one written again, and a dive back in the log', async () => {
    const conflictDrafts = [lost(mine())];
    const stores = [
      createMemoryLocalStore({ conflictDrafts: [{ ...lost(mine()), writtenAt: 2000 }] }),
      createMemoryLocalStore({ conflictDrafts, outbox: [outboxEntry(1, mine())] }),
      createMemoryLocalStore({
        conflictDrafts,
        tables: { events: [event], participations: [participation] },
      }),
    ];
    for (const store of stores) {
      await expect(dismissLostChange(store, 'e1', 1000)).resolves.toBe('gone');
      expect(store.snapshot().conflictDrafts.size).toBe(1);
    }
  });
});
