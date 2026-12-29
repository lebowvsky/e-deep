import { describe, expect, it } from 'vitest';
import { ApiError } from '../http';
import { applyPage } from './applyPage';
import type { LocalStore, LocalStoreTransaction, OutboxEntry } from './localStore';
import { recordSiteWrite } from './outbox';
import { applyPushResults, pushOutbox, recordFieldErrors } from './push';
import { NEVER_SERVED } from './syncInstants';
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
  syncDiveWrite,
  syncEvent,
  syncParticipation,
  syncPage,
  syncPushAnswer,
  syncSite,
  syncSiteWrite,
  tombstone,
} from '../testing/sync/syncFixtures';

const entry = (seq: number, change: OutboxEntry['change'], id: string): OutboxEntry => ({
  ...outboxEntry(seq, change),
  id,
});

describe('recordFieldErrors', () => {
  it('keys the errors of a change by their path in its record', () => {
    expect(
      recordFieldErrors(
        {
          'changes.1.record.participation.maxDepthM': ['max'],
          'changes.1.id': ['uuid'],
          'changes.10.record.name': ['required'],
          lastPulledAt: ['format'],
        },
        1,
      ),
    ).toEqual({
      'participation.maxDepthM': ['max'],
      id: ['uuid'],
      'changes.10.record.name': ['required'],
      lastPulledAt: ['format'],
    });
  });
});

describe('applyPushResults', () => {
  it('removes an applied entry and stamps its rows with the server instant', async () => {
    const sent = entry(1, diveChange('e1', 's1', T1), 'e1');
    const store = createMemoryLocalStore({
      tables: { events: [syncEvent('e1', 's1')], participations: [syncParticipation('p1', 'e1')] },
      outbox: [sent],
    });

    const counts = await applyPushResults(
      store,
      [sent],
      syncPushAnswer([{ status: 'applied', id: 'e1', updatedAt: T2 }]),
    );

    expect(counts).toEqual({ applied: 1, conflicts: 0, merged: 0, blocked: 0 });
    const { outbox, tables } = store.snapshot();
    expect(outbox).toEqual([]);
    expect(tables.events.get('e1')?.updatedAt).toBe(T2);
    expect(tables.participations.get('p1')?.updatedAt).toBe(T2);
  });

  it('rebases an entry rewritten while it was pushed', async () => {
    const sent = entry(1, siteChange('s1', T1), 's1');
    const rewritten = entry(2, siteChange('s1', T1, { name: 'Newer' }), 's1');
    const store = createMemoryLocalStore({ outbox: [rewritten] });

    await applyPushResults(
      store,
      [sent],
      syncPushAnswer([{ status: 'applied', id: 's1', updatedAt: T2 }]),
    );

    expect(store.snapshot().outbox).toEqual([
      entry(2, siteChange('s1', T2, { name: 'Newer' }), 's1'),
    ]);
  });

  it('applies the server version of a conflict and keeps the local one as a draft', async () => {
    const sent = entry(1, siteChange('s1', T1, { name: 'Mine' }), 's1');
    const current = syncSite('s1', { name: 'Theirs', updatedAt: T2 });
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1', { name: 'Mine' })] },
      outbox: [sent],
    });

    const counts = await applyPushResults(
      store,
      [sent],
      syncPushAnswer([
        {
          status: 'rejected',
          id: 's1',
          reason: 'conflict',
          current: { kind: 'site', row: current },
        },
      ]),
    );

    expect(counts.conflicts).toBe(1);
    const { outbox, tables, conflictDrafts } = store.snapshot();
    expect(outbox).toEqual([]);
    expect(tables.sites.get('s1')).toEqual(current);
    expect(conflictDrafts.get('s1')).toEqual({
      id: 's1',
      change: sent.change,
      writtenAt: null,
      reason: 'conflict',
      current: { kind: 'site', row: current },
    });
  });

  it("moves the local dives of a merged site and drops its entry, not the dives' entries", async () => {
    const sent = entry(1, siteChange('s1', T1), 's1');
    const dive = entry(2, diveChange('e1', 's1', null), 'e1');
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1'), syncSite('s2')], events: [syncEvent('e1', 's1')] },
      outbox: [sent, dive],
    });

    const counts = await applyPushResults(
      store,
      [sent],
      syncPushAnswer([
        {
          status: 'rejected',
          id: 's1',
          reason: 'merged',
          current: { kind: 'site', row: siteTombstone('s1', 's2') },
        },
      ]),
    );

    expect(counts.merged).toBe(1);
    const { outbox, tables } = store.snapshot();
    expect([...tables.sites.keys()]).toEqual(['s2']);
    expect(tables.events.get('e1')?.siteId).toBe('s2');
    // The server redirects the dive pushed on the merged site (RG-36): its entry is left as is.
    expect(outbox).toEqual([dive]);
  });

  it('blocks invalid and failed entries, unless rewritten since', async () => {
    const invalid = entry(1, siteChange('s1', T1), 's1');
    const failed = entry(2, diveChange('e1', 's1', T1), 'e1');
    const rewritten = entry(3, diveChange('e2', 's1', T1), 'e2');
    const store = createMemoryLocalStore({
      outbox: [invalid, failed, { ...rewritten, seq: 4 }],
    });

    const counts = await applyPushResults(
      store,
      [invalid, failed, rewritten],
      syncPushAnswer([
        { status: 'invalid', id: 's1', fieldErrors: { 'changes.0.record.name': ['required'] } },
        { status: 'failed', id: 'e1', code: 'invalid-reference' },
        { status: 'failed', id: 'e2', code: 'invalid-reference' },
      ]),
    );

    expect(counts.blocked).toBe(2);
    expect(store.snapshot().outbox.map(({ id, blocked }) => ({ id, blocked }))).toEqual([
      { id: 's1', blocked: { kind: 'invalid', fieldErrors: { name: ['required'] } } },
      { id: 'e1', blocked: { kind: 'failed', code: 'invalid-reference' } },
      { id: 'e2', blocked: null },
    ]);
  });

  it('refuses an answer without one result per change', async () => {
    const sent = entry(1, siteChange('s1', T1), 's1');
    const store = createMemoryLocalStore({ outbox: [sent] });

    await expect(applyPushResults(store, [sent], syncPushAnswer([]))).rejects.toThrow(
      'The push answered 0 results for 1 changes.',
    );
    await expect(
      applyPushResults(
        store,
        [sent],
        syncPushAnswer([{ status: 'applied', id: 's9', updatedAt: T2 }]),
      ),
    ).rejects.toThrow('out of the order');
    expect(store.snapshot().outbox).toEqual([sent]);
  });
});

describe('pushOutbox', () => {
  it('sends the outbox batch after batch and settles each', async () => {
    const outbox = Array.from({ length: 30 }, (_, index) =>
      entry(index + 1, siteChange(`s${index}`, null), `s${index}`),
    );
    const store = createMemoryLocalStore({ outbox });
    const appliedAll = (request: { changes: ReadonlyArray<OutboxEntry['change']> }) =>
      syncPushAnswer(
        request.changes.map((change) => ({
          status: 'applied' as const,
          id: change.kind === 'site' ? change.record.id : '',
          updatedAt: T2,
        })),
      );
    const { api, pushes } = scriptedSyncApi({ pushes: [appliedAll, appliedAll] });

    const summary = await pushOutbox({ api, store, lastPulledAt: T3 });

    expect(summary).toEqual({ batches: 2, applied: 30, conflicts: 0, merged: 0, blocked: 0 });
    expect(pushes.map(({ changes }) => changes.length)).toEqual([25, 5]);
    expect(pushes[0]?.lastPulledAt).toBe(T3);
    expect(store.snapshot().outbox).toEqual([]);
  });

  it('sends a blocked entry no more, and stops when nothing is left to send', async () => {
    const sent = entry(1, siteChange('s1', T1), 's1');
    const store = createMemoryLocalStore({ outbox: [sent] });
    const { api, pushes } = scriptedSyncApi({
      pushes: [syncPushAnswer([{ status: 'failed', id: 's1', code: 'identifier-conflict' }])],
    });

    const summary = await pushOutbox({ api, store, lastPulledAt: T3 });

    expect(summary.blocked).toBe(1);
    expect(pushes).toHaveLength(1);
  });
});

/** `store` whose transactions log each `delete` and `upsert` as `table:id`, in order. */
function recording(store: LocalStore, log: string[]): LocalStore {
  return {
    transaction: (work) =>
      store.transaction((tx) =>
        work({
          ...tx,
          upsert: (table, record) => {
            log.push(`upsert ${table}:${record.id}`);
            return tx.upsert(table, record);
          },
          delete: (table, id) => {
            log.push(`delete ${table}:${id}`);
            return tx.delete(table, id);
          },
        }),
      ),
  };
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

/** The write of a site as `recordSiteWrite` takes it. */
function siteWrite(id: string, name: string) {
  const { baseUpdatedAt: _base, ...site } = syncSiteWrite(id, null, { name });
  return site;
}

const diveOn = (eventId: string, siteId: string, base: string | null, notes: string) =>
  diveChange(eventId, siteId, base, {
    participation: { ...syncDiveWrite(eventId, siteId, base).participation, notes },
  });

describe('applyPushResults, in depth', () => {
  it('stamps an applied site and removes its entry', async () => {
    const sent = outboxEntry(1, siteChange('s1', T1));
    const store = createMemoryLocalStore({ tables: { sites: [syncSite('s1')] }, outbox: [sent] });

    await applyPushResults(
      store,
      [sent],
      syncPushAnswer([{ status: 'applied', id: 's1', updatedAt: T2 }]),
    );

    const { outbox, tables } = store.snapshot();
    expect(outbox).toEqual([]);
    expect(tables.sites.get('s1')).toEqual(syncSite('s1', { updatedAt: T2 }));
  });

  it('keeps a dive rewritten during its push, on the new base, its seq and rows stamped', async () => {
    const sent = outboxEntry(1, diveOn('e1', 's1', T1, 'pushed'));
    const rewritten = outboxEntry(2, diveOn('e1', 's1', T1, 'newer'));
    const store = createMemoryLocalStore({
      tables: { events: [syncEvent('e1', 's1')], participations: [syncParticipation('p1', 'e1')] },
      outbox: [rewritten],
    });

    const counts = await applyPushResults(
      store,
      [sent],
      syncPushAnswer([{ status: 'applied', id: 'e1', updatedAt: T2 }]),
    );

    expect(counts.applied).toBe(1);
    const { outbox, tables } = store.snapshot();
    expect(outbox).toEqual([outboxEntry(2, diveOn('e1', 's1', T2, 'newer'))]);
    expect(tables.events.get('e1')?.updatedAt).toBe(T2);
    expect(tables.participations.get('p1')?.updatedAt).toBe(T2);
  });

  it('removes an applied dive-delete, its rows being gone already', async () => {
    const sent = outboxEntry(1, diveDeleteChange('e1', T1));
    const store = createMemoryLocalStore({ outbox: [sent] });

    const counts = await applyPushResults(
      store,
      [sent],
      syncPushAnswer([{ status: 'applied', id: 'e1', updatedAt: T2 }]),
    );

    expect(counts.applied).toBe(1);
    expect(store.snapshot().outbox).toEqual([]);
    expect(store.snapshot().tables.events.size).toBe(0);
  });

  it('applies a dive conflict whose participation is a tombstone, the latest local change kept', async () => {
    const sent = outboxEntry(1, diveOn('e1', 's1', T1, 'pushed'));
    const latest = outboxEntry(2, diveOn('e1', 's1', T1, 'newer'));
    const currentEvent = syncEvent('e1', 's2', { updatedAt: T2 });
    const current = { kind: 'dive' as const, event: currentEvent, participation: tombstone('p1') };
    const store = createMemoryLocalStore({
      tables: { events: [syncEvent('e1', 's1')], participations: [syncParticipation('p1', 'e1')] },
      outbox: [latest],
    });

    const counts = await applyPushResults(
      store,
      [sent],
      syncPushAnswer([{ status: 'rejected', id: 'e1', reason: 'conflict', current }]),
    );

    expect(counts).toEqual({ applied: 0, conflicts: 1, merged: 0, blocked: 0 });
    const { outbox, tables, conflictDrafts } = store.snapshot();
    expect(outbox).toEqual([]);
    expect(tables.events.get('e1')).toEqual(currentEvent);
    expect(tables.participations.size).toBe(0);
    expect([...conflictDrafts.values()]).toEqual([
      { id: 'e1', change: latest.change, reason: 'conflict', current, writtenAt: null },
    ]);
  });

  it('applies a stale-restore onto a deleted dive, children first, and keeps the draft', async () => {
    const sent = outboxEntry(1, diveChange('e1', 's1', T1));
    const current = {
      kind: 'dive' as const,
      event: tombstone('e1'),
      participation: tombstone('p1'),
    };
    const memory = createMemoryLocalStore({
      tables: { events: [syncEvent('e1', 's1')], participations: [syncParticipation('p1', 'e1')] },
      outbox: [sent],
    });
    const log: string[] = [];

    await applyPushResults(
      recording(memory, log),
      [sent],
      syncPushAnswer([{ status: 'rejected', id: 'e1', reason: 'stale-restore', current }]),
    );

    expect(log).toEqual(['delete participations:p1', 'delete events:e1']);
    const { outbox, tables, conflictDrafts } = memory.snapshot();
    expect(outbox).toEqual([]);
    expect(tables.events.size).toBe(0);
    expect(tables.participations.size).toBe(0);
    expect(conflictDrafts.get('e1')).toEqual({
      id: 'e1',
      change: sent.change,
      writtenAt: null,
      reason: 'stale-restore',
      current,
    });
  });

  it('applies a site deleted on the server as the current of a conflict', async () => {
    const sent = outboxEntry(1, siteChange('s1', T1));
    const current = { kind: 'site' as const, row: siteTombstone('s1') };
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1')], events: [syncEvent('e1', 's1')] },
      outbox: [sent],
    });

    await applyPushResults(
      store,
      [sent],
      syncPushAnswer([{ status: 'rejected', id: 's1', reason: 'stale-restore', current }]),
    );

    const { tables, conflictDrafts } = store.snapshot();
    expect(tables.sites.size).toBe(0);
    expect(tables.events.get('e1')?.siteId).toBe('s1');
    expect(conflictDrafts.get('s1')?.reason).toBe('stale-restore');
  });

  it('keeps a draft and touches no row when the conflict sends no current', async () => {
    const sent = outboxEntry(1, siteChange('s1', T1, { name: 'Mine' }));
    const local = syncSite('s1', { name: 'Mine' });
    const store = createMemoryLocalStore({ tables: { sites: [local] }, outbox: [sent] });

    await applyPushResults(
      store,
      [sent],
      syncPushAnswer([{ status: 'rejected', id: 's1', reason: 'conflict', current: null }]),
    );

    const { outbox, tables, conflictDrafts } = store.snapshot();
    expect(outbox).toEqual([]);
    expect(tables.sites.get('s1')).toEqual(local);
    expect(conflictDrafts.get('s1')).toEqual({
      id: 's1',
      change: sent.change,
      writtenAt: null,
      reason: 'conflict',
      current: null,
    });
  });

  it('handles a merged reject that names no target as a conflict', async () => {
    const sent = outboxEntry(1, siteChange('s1', T1));
    const store = createMemoryLocalStore({ tables: { sites: [syncSite('s1')] }, outbox: [sent] });

    const counts = await applyPushResults(
      store,
      [sent],
      syncPushAnswer([{ status: 'rejected', id: 's1', reason: 'merged', current: null }]),
    );

    expect(counts).toEqual({ applied: 0, conflicts: 1, merged: 0, blocked: 0 });
    expect(store.snapshot().conflictDrafts.get('s1')?.reason).toBe('conflict');
    expect(store.snapshot().tables.sites.has('s1')).toBe(true);
  });

  it('drops the edit of a merged site without a draft, even rewritten during the push', async () => {
    const sent = outboxEntry(1, siteChange('s1', T1, { name: 'Pushed' }));
    const rewritten = outboxEntry(2, siteChange('s1', T1, { name: 'Newer' }));
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1'), syncSite('s2')] },
      outbox: [rewritten],
    });

    const counts = await applyPushResults(
      store,
      [sent],
      syncPushAnswer([
        {
          status: 'rejected',
          id: 's1',
          reason: 'merged',
          current: { kind: 'site', row: siteTombstone('s1', 's2') },
        },
      ]),
    );

    expect(counts.merged).toBe(1);
    const { outbox, tables, conflictDrafts } = store.snapshot();
    expect(outbox).toEqual([]);
    expect(conflictDrafts.size).toBe(0);
    expect([...tables.sites.keys()]).toEqual(['s2']);
  });

  it('removes a dive applied in the batch of its merged site, never to be sent again', async () => {
    const site = outboxEntry(1, siteChange('s1', T1));
    const dive = outboxEntry(2, diveChange('e1', 's1', null));
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1'), syncSite('s2')], events: [syncEvent('e1', 's1')] },
      outbox: [site, dive],
    });
    const { api, pushes } = scriptedSyncApi({
      pushes: [
        syncPushAnswer([
          {
            status: 'rejected',
            id: 's1',
            reason: 'merged',
            current: { kind: 'site', row: siteTombstone('s1', 's2') },
          },
          { status: 'applied', id: 'e1', updatedAt: T2 },
        ]),
      ],
    });

    const summary = await pushOutbox({ api, store, lastPulledAt: T3 });

    expect(summary).toEqual({ batches: 1, applied: 1, conflicts: 0, merged: 1, blocked: 0 });
    expect(pushes).toHaveLength(1);
    const { outbox, tables } = store.snapshot();
    expect(outbox).toEqual([]);
    expect(tables.events.get('e1')).toEqual(syncEvent('e1', 's2', { updatedAt: T2 }));
  });

  it('blocks an invalid change that has no id, its errors keyed by its index in the batch', async () => {
    const first = outboxEntry(1, siteChange('s1', null));
    const second = outboxEntry(2, diveChange('e1', 's1', null));
    const store = createMemoryLocalStore({ outbox: [first, second] });

    const counts = await applyPushResults(
      store,
      [first, second],
      syncPushAnswer([
        { status: 'applied', id: 's1', updatedAt: T2 },
        {
          status: 'invalid',
          id: null,
          fieldErrors: { 'changes.1.record.participation.maxDepthM': ['max'] },
        },
      ]),
    );

    expect(counts).toEqual({ applied: 1, conflicts: 0, merged: 0, blocked: 1 });
    expect(store.snapshot().outbox).toEqual([
      outboxEntry(2, second.change, {
        kind: 'invalid',
        fieldErrors: { 'participation.maxDepthM': ['max'] },
      }),
    ]);
  });

  it('blocks an entry for each failure code as the push names it', async () => {
    const sent = outboxEntry(1, diveChange('e1', 's1', T1));
    const store = createMemoryLocalStore({ outbox: [sent] });

    await applyPushResults(
      store,
      [sent],
      syncPushAnswer([{ status: 'failed', id: 'e1', code: 'inactive-certification-level' }]),
    );

    expect(store.snapshot().outbox[0]?.blocked).toEqual({
      kind: 'failed',
      code: 'inactive-certification-level',
    });
  });

  it('matches results whose ids come back in another case', async () => {
    const upper = '0193A1B2-C3D4-7E5F-8A9B-0C1D2E3F4A5B';
    const sent = outboxEntry(1, siteChange(upper, T1));
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite(upper)] },
      outbox: [sent],
    });

    await applyPushResults(
      store,
      [sent],
      syncPushAnswer([{ status: 'applied', id: upper.toLowerCase(), updatedAt: T2 }]),
    );

    const { outbox, tables } = store.snapshot();
    expect(sent.id).toBe(upper.toLowerCase());
    expect(outbox).toEqual([]);
    expect(tables.sites.get(upper.toLowerCase())?.updatedAt).toBe(T2);
  });

  it('applies nothing of a batch whose local transaction fails', async () => {
    const applied = outboxEntry(1, siteChange('s1', T1));
    const conflicted = outboxEntry(2, siteChange('s2', T1));
    const memory = createMemoryLocalStore({
      tables: { sites: [syncSite('s1'), syncSite('s2')] },
      outbox: [applied, conflicted],
    });
    const before = memory.snapshot();

    await expect(
      applyPushResults(
        failingOn(memory, 'putConflictDraft'),
        [applied, conflicted],
        syncPushAnswer([
          { status: 'applied', id: 's1', updatedAt: T2 },
          {
            status: 'rejected',
            id: 's2',
            reason: 'conflict',
            current: { kind: 'site', row: syncSite('s2', { updatedAt: T2 }) },
          },
        ]),
      ),
    ).rejects.toThrow('disk full');

    expect(memory.snapshot()).toEqual(before);
  });

  it('refuses more results than changes', async () => {
    const sent = outboxEntry(1, siteChange('s1', T1));
    const store = createMemoryLocalStore({ outbox: [sent] });

    await expect(
      applyPushResults(
        store,
        [sent],
        syncPushAnswer([
          { status: 'applied', id: 's1', updatedAt: T2 },
          { status: 'applied', id: 's2', updatedAt: T2 },
        ]),
      ),
    ).rejects.toThrow('The push answered 2 results for 1 changes.');
    expect(store.snapshot().outbox).toEqual([sent]);
  });
});

describe('the current of a rejected result, checked against the change sent', () => {
  const ANOTHER_RECORD = 'The push answered a rejected result whose current is another record.';

  /** A store holding a site `s1`, a dive `e1` (participation `p1`) and a held dive `e2`. */
  function heldStore(outbox: OutboxEntry[]) {
    return createMemoryLocalStore({
      tables: {
        sites: [syncSite('s1'), syncSite('s2')],
        events: [syncEvent('e1', 's1'), syncEvent('e2', 's1')],
        participations: [syncParticipation('p1', 'e1'), syncParticipation('p2', 'e2')],
      },
      outbox,
    });
  }

  it('refuses a site current whose id is another site, the batch untouched', async () => {
    const sent = outboxEntry(1, siteChange('s1', T1));
    const held = outboxEntry(2, siteChange('s2', T1));
    const store = heldStore([sent, held]);
    const before = store.snapshot();

    await expect(
      applyPushResults(
        store,
        [sent],
        syncPushAnswer([
          {
            status: 'rejected',
            id: 's1',
            reason: 'conflict',
            current: { kind: 'site', row: syncSite('s2', { name: 'Forged', updatedAt: T2 }) },
          },
        ]),
      ),
    ).rejects.toThrow(ANOTHER_RECORD);
    expect(store.snapshot()).toEqual(before);
  });

  it('refuses a dive current whose event is another dive', async () => {
    const sent = outboxEntry(1, diveChange('e1', 's1', T1));
    const store = heldStore([sent, outboxEntry(2, diveChange('e2', 's1', T1))]);
    const before = store.snapshot();

    await expect(
      applyPushResults(
        store,
        [sent],
        syncPushAnswer([
          {
            status: 'rejected',
            id: 'e1',
            reason: 'conflict',
            current: {
              kind: 'dive',
              event: syncEvent('e2', 's2', { updatedAt: T2 }),
              participation: syncParticipation('p2', 'e2', { updatedAt: T2 }),
            },
          },
        ]),
      ),
    ).rejects.toThrow(ANOTHER_RECORD);
    expect(store.snapshot()).toEqual(before);
  });

  it('refuses a current of the wrong kind, for a site and for a dive-delete', async () => {
    const site = outboxEntry(1, siteChange('s1', T1));
    const deletion = outboxEntry(2, diveDeleteChange('e1', T1));
    const store = heldStore([site, deletion]);
    const before = store.snapshot();

    await expect(
      applyPushResults(
        store,
        [site],
        syncPushAnswer([
          {
            status: 'rejected',
            id: 's1',
            reason: 'conflict',
            current: { kind: 'dive', event: tombstone('s1'), participation: tombstone('p1') },
          },
        ]),
      ),
    ).rejects.toThrow(ANOTHER_RECORD);
    await expect(
      applyPushResults(
        store,
        [deletion],
        syncPushAnswer([
          {
            status: 'rejected',
            id: 'e1',
            reason: 'conflict',
            current: { kind: 'site', row: siteTombstone('e1') },
          },
        ]),
      ),
    ).rejects.toThrow(ANOTHER_RECORD);
    expect(store.snapshot()).toEqual(before);
  });

  it('refuses a dive current whose live participation belongs to another event', async () => {
    const sent = outboxEntry(1, diveChange('e1', 's1', T1));
    const store = heldStore([sent, outboxEntry(2, diveChange('e2', 's1', T1))]);
    const before = store.snapshot();

    await expect(
      applyPushResults(
        store,
        [sent],
        syncPushAnswer([
          {
            status: 'rejected',
            id: 'e1',
            reason: 'conflict',
            current: {
              kind: 'dive',
              event: syncEvent('e1', 's1', { updatedAt: T2 }),
              participation: syncParticipation('p2', 'e2', { notes: 'Forged', updatedAt: T2 }),
            },
          },
        ]),
      ),
    ).rejects.toThrow(ANOTHER_RECORD);
    expect(store.snapshot()).toEqual(before);
  });

  it('applies nothing of the batch, results before the mismatch included', async () => {
    const applied = outboxEntry(1, siteChange('s1', T1));
    const conflicted = outboxEntry(2, diveChange('e1', 's1', T1));
    const store = heldStore([applied, conflicted]);
    const before = store.snapshot();

    await expect(
      applyPushResults(
        store,
        [applied, conflicted],
        syncPushAnswer([
          { status: 'applied', id: 's1', updatedAt: T2 },
          {
            status: 'rejected',
            id: 'e1',
            reason: 'stale-restore',
            current: { kind: 'dive', event: tombstone('e2'), participation: tombstone('p2') },
          },
        ]),
      ),
    ).rejects.toThrow(ANOTHER_RECORD);
    expect(store.snapshot()).toEqual(before);
  });

  it('accepts a current whose ids come back in another case', async () => {
    const event = '0193A1B2-C3D4-7E5F-8A9B-0C1D2E3F4A5B';
    const site = '0193A1B2-C3D4-7E5F-8A9B-0C1D2E3F4A5C';
    const dive = outboxEntry(1, diveChange(event, 's1', T1));
    const siteEntry = outboxEntry(2, siteChange(site.toLowerCase(), T1));
    const store = createMemoryLocalStore({
      tables: {
        sites: [syncSite('s1'), syncSite(site.toLowerCase())],
        events: [syncEvent(event.toLowerCase(), 's1')],
        participations: [syncParticipation('p1', event.toLowerCase())],
      },
      outbox: [dive, siteEntry],
    });
    const currentEvent = syncEvent(event, 's1', { updatedAt: T2 });
    const currentParticipation = syncParticipation('p1', event, { notes: 'Theirs', updatedAt: T2 });

    const counts = await applyPushResults(
      store,
      [dive, siteEntry],
      syncPushAnswer([
        {
          status: 'rejected',
          id: event.toLowerCase(),
          reason: 'conflict',
          current: { kind: 'dive', event: currentEvent, participation: currentParticipation },
        },
        {
          status: 'rejected',
          id: site,
          reason: 'conflict',
          current: { kind: 'site', row: syncSite(site.toUpperCase(), { updatedAt: T2 }) },
        },
      ]),
    );

    expect(counts.conflicts).toBe(2);
    expect(store.snapshot().outbox).toEqual([]);
  });

  it('accepts a merged site tombstone naming another site as its target', async () => {
    const sent = outboxEntry(1, siteChange('s1', T1));
    const store = heldStore([sent]);

    const counts = await applyPushResults(
      store,
      [sent],
      syncPushAnswer([
        {
          status: 'rejected',
          id: 's1',
          reason: 'merged',
          current: { kind: 'site', row: siteTombstone('s1', 's2') },
        },
      ]),
    );

    expect(counts.merged).toBe(1);
    expect(store.snapshot().tables.events.get('e1')?.siteId).toBe('s2');
  });
});

describe('pushOutbox, in depth', () => {
  it('blocks a change too large to send and pushes the others', async () => {
    const huge = outboxEntry(1, diveOn('e1', 's1', T1, 'é'.repeat(50_000)));
    const small = outboxEntry(2, siteChange('s1', T1));
    const store = createMemoryLocalStore({ outbox: [huge, small] });
    const { api, pushes } = scriptedSyncApi({
      pushes: [syncPushAnswer([{ status: 'applied', id: 's1', updatedAt: T2 }])],
    });

    const summary = await pushOutbox({ api, store, lastPulledAt: T3 });

    expect(summary).toEqual({ batches: 1, applied: 1, conflicts: 0, merged: 0, blocked: 1 });
    expect(pushes.map(({ changes }) => changes.length)).toEqual([1]);
    expect(store.snapshot().outbox).toEqual([outboxEntry(1, huge.change, { kind: 'too-large' })]);
  });

  it('calls nothing when only a change too large is left', async () => {
    const huge = outboxEntry(1, diveOn('e1', 's1', T1, 'é'.repeat(50_000)));
    const store = createMemoryLocalStore({ outbox: [huge] });
    const { api, pushes } = scriptedSyncApi({});

    const summary = await pushOutbox({ api, store, lastPulledAt: T3 });

    expect(summary.blocked).toBe(1);
    expect(pushes).toEqual([]);
  });

  it('pushes again, on the new base, a site rewritten while its push was on the way', async () => {
    const store = createMemoryLocalStore({ outbox: [outboxEntry(1, siteChange('s1', T1))] });
    const { api, pushes } = scriptedSyncApi({
      pushes: [
        () => {
          // A local write lands while the answer is on its way.
          void store.transaction((tx) => recordSiteWrite(tx, siteWrite('s1', 'Newer'), T1));
          return syncPushAnswer([{ status: 'applied', id: 's1', updatedAt: T2 }]);
        },
        syncPushAnswer([{ status: 'applied', id: 's1', updatedAt: T3 }]),
      ],
    });

    const summary = await pushOutbox({ api, store, lastPulledAt: T3 });

    expect(summary.applied).toBe(2);
    expect(pushes[1]?.changes).toEqual([siteChange('s1', T2, { name: 'Newer' })]);
    expect(store.snapshot().outbox).toEqual([]);
  });

  it('keeps the batches settled before an answer that breaks the count', async () => {
    const outbox = Array.from({ length: 26 }, (_, index) =>
      outboxEntry(index + 1, siteChange(`s${index}`, null)),
    );
    const store = createMemoryLocalStore({ outbox });
    const appliedAll = (request: { changes: ReadonlyArray<OutboxEntry['change']> }) =>
      syncPushAnswer(
        request.changes.map((change) => ({
          status: 'applied' as const,
          id: change.kind === 'site' ? change.record.id : '',
          updatedAt: T2,
        })),
      );
    const { api } = scriptedSyncApi({ pushes: [appliedAll, syncPushAnswer([])] });

    await expect(pushOutbox({ api, store, lastPulledAt: T3 })).rejects.toThrow(
      'The push answered 0 results for 1 changes.',
    );
    expect(store.snapshot().outbox).toEqual([{ ...outbox[25], sent: true }]);
  });
});

describe('pushing the dives of a merged site', () => {
  it('sends a dive entry on its old site after a pull served the merge', async () => {
    const dive = outboxEntry(1, diveChange('e1', 's1', T1));
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1'), syncSite('s2')], events: [syncEvent('e1', 's1')] },
      outbox: [dive],
    });
    const { api, pushes } = scriptedSyncApi({
      pushes: [syncPushAnswer([{ status: 'applied', id: 'e1', updatedAt: T3 }])],
    });

    await applyPage(store, syncPage({ sites: [siteTombstone('s1', 's2')] }));
    expect(store.snapshot().outbox).toEqual([dive]);
    expect(store.snapshot().tables.events.get('e1')?.siteId).toBe('s2');

    await pushOutbox({ api, store, lastPulledAt: T3 });

    expect(pushes.map(({ changes }) => changes)).toEqual([[dive.change]]);
    expect(store.snapshot().outbox).toEqual([]);
  });
});

describe('the server copy and the sent mark through a push', () => {
  it('marks the entries of a batch sent before the call', async () => {
    const store = createMemoryLocalStore({ outbox: [outboxEntry(1, siteChange('s1', T1))] });
    const seen: boolean[] = [];
    const { api } = scriptedSyncApi({
      pushes: [
        () => {
          seen.push(...store.snapshot().outbox.map(({ sent }) => sent));
          return new ApiError('network', 'offline');
        },
      ],
    });

    await expect(pushOutbox({ api, store, lastPulledAt: T3 })).rejects.toThrow('offline');

    expect(seen).toEqual([true]);
    expect(store.snapshot().outbox).toEqual([
      outboxEntry(1, siteChange('s1', T1), null, { sent: true }),
    ]);
  });

  it('forgets the server copy of a version rewritten while the previous one was applied', async () => {
    const copy = { kind: 'site' as const, row: syncSite('s1') };
    const sent = outboxEntry(1, siteChange('s1', T1), null, { serverCopy: copy, sent: true });
    const rewritten = { ...sent, seq: 2, change: siteChange('s1', T1, { name: 'Newer' }) };
    const store = createMemoryLocalStore({ outbox: [rewritten] });

    await applyPushResults(
      store,
      [sent],
      syncPushAnswer([{ status: 'applied', id: 's1', updatedAt: T2 }]),
    );

    expect(store.snapshot().outbox).toEqual([
      outboxEntry(2, siteChange('s1', T2, { name: 'Newer' }), null, {
        serverCopy: { kind: 'unknown' },
        sent: true,
      }),
    ]);
  });
});

describe('settling the creation of a dive deleted on its way', () => {
  const creation = diveChange('e1', 's1', null);
  const sent = outboxEntry(1, creation, null, { sent: true });
  const pending = outboxEntry(2, creation, null, { sent: true, deleteAfterCreation: true });
  /** Asks the server whether it holds the dive, to delete it. */
  const probe = diveDeleteChange('e1', NEVER_SERVED);

  /** The store after `result` settles `sent` while the outbox holds `held`. */
  async function settled(result: Parameters<typeof syncPushAnswer>[0][number], held = pending) {
    const store = createMemoryLocalStore({ outbox: [held] });
    const counts = await applyPushResults(store, [sent], syncPushAnswer([result]));
    return { counts, outbox: store.snapshot().outbox };
  }

  it('turns an applied creation into the deletion of the dive created', async () => {
    const { counts, outbox } = await settled({ status: 'applied', id: 'e1', updatedAt: T2 });

    expect(counts.applied).toBe(1);
    expect(outbox).toEqual([
      outboxEntry(3, diveDeleteChange('e1', T2), null, { serverCopy: { kind: 'unknown' } }),
    ]);
  });

  it('settles the same way a result for the marked version itself, with a new seq', async () => {
    const store = createMemoryLocalStore({ outbox: [pending] });

    await applyPushResults(
      store,
      [pending],
      syncPushAnswer([{ status: 'applied', id: 'e1', updatedAt: T2 }]),
    );

    expect(store.snapshot().outbox).toEqual([
      outboxEntry(3, diveDeleteChange('e1', T2), null, { serverCopy: { kind: 'unknown' } }),
    ]);
  });

  it('deletes on the latest instant of the dive a conflict answers with', async () => {
    const current = {
      kind: 'dive' as const,
      event: syncEvent('e1', 's1', { updatedAt: T3 }),
      participation: syncParticipation('p1', 'e1', { updatedAt: T2 }),
    };

    const { counts, outbox } = await settled({
      status: 'rejected',
      id: 'e1',
      reason: 'conflict',
      current,
    });

    expect(counts).toEqual({ applied: 0, conflicts: 0, merged: 0, blocked: 0 });
    expect(outbox).toEqual([
      outboxEntry(3, diveDeleteChange('e1', T3), null, { serverCopy: current }),
    ]);
  });

  it.each([
    [
      'a conflict on a dive deleted already',
      {
        status: 'rejected' as const,
        id: 'e1',
        reason: 'stale-restore' as const,
        current: { kind: 'dive' as const, event: tombstone('e1'), participation: tombstone('p1') },
      },
    ],
  ])('drops the entry on %s, nothing to delete on the server', async (_what, result) => {
    const { counts, outbox } = await settled(result);

    expect(counts.blocked).toBe(0);
    expect(outbox).toEqual([]);
  });

  it.each([
    ['invalid', { status: 'invalid' as const, id: 'e1', fieldErrors: { x: ['y'] } }],
    ['failed', { status: 'failed' as const, id: 'e1', code: 'identifier-conflict' as const }],
  ])('asks about an earlier version when the creation is %s', async (_what, result) => {
    const { counts, outbox } = await settled(result);

    expect(counts.blocked).toBe(0);
    expect(outbox).toEqual([outboxEntry(3, probe, null, { serverCopy: null })]);
  });

  it.each([
    ['has no such dive', { status: 'failed' as const, id: 'e1', code: 'not-found' as const }],
    ['has deleted it already', { status: 'applied' as const, id: 'e1', updatedAt: T2 }],
  ])('is done once the server %s', async (_what, result) => {
    const store = createMemoryLocalStore({ outbox: [outboxEntry(1, probe)] });
    const { api, pushes } = scriptedSyncApi({ pushes: [syncPushAnswer([result])] });

    const summary = await pushOutbox({ api, store, lastPulledAt: T3 });

    expect(summary.blocked).toBe(0);
    expect(pushes.map(({ changes }) => changes)).toEqual([[probe]]);
    expect(store.snapshot().outbox).toEqual([]);
  });

  it('deletes the earlier version the server turns out to hold, without a conflict', async () => {
    const store = createMemoryLocalStore({ outbox: [outboxEntry(1, probe)] });
    const current = {
      kind: 'dive' as const,
      event: syncEvent('e1', 's1', { updatedAt: T2 }),
      participation: syncParticipation('p1', 'e1', { updatedAt: T1 }),
    };
    const { api, pushes } = scriptedSyncApi({
      pushes: [
        syncPushAnswer([{ status: 'rejected', id: 'e1', reason: 'conflict', current }]),
        syncPushAnswer([{ status: 'applied', id: 'e1', updatedAt: T3 }]),
      ],
    });

    const summary = await pushOutbox({ api, store, lastPulledAt: T3 });

    expect(summary.conflicts).toBe(0);
    expect(pushes.map(({ changes }) => changes)).toEqual([[probe], [diveDeleteChange('e1', T2)]]);
    const { outbox, conflictDrafts, tables } = store.snapshot();
    expect([outbox.length, conflictDrafts.size, tables.events.size]).toEqual([0, 0, 0]);
  });

  it('is done when the server no longer has the dive it had served', async () => {
    const store = createMemoryLocalStore({ outbox: [outboxEntry(1, diveDeleteChange('e1', T1))] });
    const { api } = scriptedSyncApi({
      pushes: [syncPushAnswer([{ status: 'failed', id: 'e1', code: 'not-found' }])],
    });

    const summary = await pushOutbox({ api, store, lastPulledAt: T3 });

    expect(summary.blocked).toBe(0);
    expect(store.snapshot().outbox).toEqual([]);
  });

  it('keeps the marked entry when the push fails, for the next cycle', async () => {
    const store = createMemoryLocalStore({ outbox: [pending] });
    const { api, pushes } = scriptedSyncApi({ pushes: [new ApiError('network', 'offline')] });

    await expect(pushOutbox({ api, store, lastPulledAt: T3 })).rejects.toThrow('offline');

    expect(pushes.map(({ changes }) => changes)).toEqual([[creation]]);
    expect(store.snapshot().outbox).toEqual([pending]);
  });

  it('pushes the deletion in a later batch of the same push', async () => {
    const store = createMemoryLocalStore({ outbox: [pending] });
    const { api, pushes } = scriptedSyncApi({
      pushes: [
        syncPushAnswer([{ status: 'applied', id: 'e1', updatedAt: T2 }]),
        syncPushAnswer([{ status: 'applied', id: 'e1', updatedAt: T3 }]),
      ],
    });

    const summary = await pushOutbox({ api, store, lastPulledAt: T3 });

    expect(summary.applied).toBe(2);
    expect(pushes.map(({ changes }) => changes)).toEqual([
      [creation],
      [diveDeleteChange('e1', T2)],
    ]);
    expect(store.snapshot().outbox).toEqual([]);
  });

  it('lets an older result settle nothing else than the creation', async () => {
    // A rewrite of the dive after the deletion was undone: an ordinary creation again.
    const recreated = outboxEntry(3, creation, null, { sent: true });
    const { outbox } = await settled({ status: 'applied', id: 'e1', updatedAt: T2 }, recreated);

    expect(outbox).toEqual([
      outboxEntry(3, diveChange('e1', 's1', T2), null, {
        serverCopy: { kind: 'unknown' },
        sent: true,
      }),
    ]);
  });
});

describe('the participation of a dive created on the device, through a push', () => {
  it('makes way for the one of a conflict current: exactly one participation, the server’s', async () => {
    const sent = outboxEntry(1, diveOn('E1', 's1', null, 'mine'));
    const current = {
      kind: 'dive' as const,
      event: syncEvent('e1', 's1', { updatedAt: T2 }),
      participation: syncParticipation('p-server', 'e1', { updatedAt: T2 }),
    };
    const store = createMemoryLocalStore({
      tables: {
        events: [syncEvent('E1', 's1')],
        participations: [syncParticipation('P-LOCAL', 'E1'), syncParticipation('p-other', 'e2')],
      },
      outbox: [sent],
    });

    await applyPushResults(
      store,
      [sent],
      syncPushAnswer([{ status: 'rejected', id: 'e1', reason: 'conflict', current }]),
    );

    const { tables } = store.snapshot();
    expect([...tables.participations.keys()].sort()).toEqual(['p-other', 'p-server']);
    expect(tables.participations.get('p-server')).toEqual(current.participation);
    expect(tables.participations.get('p-other')).toEqual(syncParticipation('p-other', 'e2'));
  });
});
