import { describe, expect, it } from 'vitest';
import type { SyncChange } from '@e-deep/shared';
import type { LocalStoreTransaction, OutboxWrite } from '../../sync';
import { createMemoryLocalStore } from './memoryLocalStore';
import {
  T1,
  T2,
  T3,
  outboxEntry,
  siteChange,
  syncEvent,
  syncLevel,
  syncParticipation,
  syncSite,
} from './syncFixtures';

/** What `putOutbox` takes for `change`, as `outboxEntry` would build its entry. */
function write(change: SyncChange): OutboxWrite {
  const { seq: _seq, blocked: _blocked, ...rest } = outboxEntry(0, change);
  return rest;
}

describe('createMemoryLocalStore', () => {
  it('commits the writes of a transaction that resolves, and returns its result', async () => {
    const store = createMemoryLocalStore();

    const result = await store.transaction(async (tx) => {
      await tx.upsert('sites', syncSite('s1'));
      await tx.writeSyncState({ cursor: 'c1', lastPulledAt: T3 });
      return 'done';
    });

    expect(result).toBe('done');
    expect([...store.snapshot().tables.sites.keys()]).toEqual(['s1']);
    expect(store.snapshot().syncState).toEqual({ cursor: 'c1', lastPulledAt: T3 });
  });

  it('drops every write of a transaction that rejects, and passes the rejection on', async () => {
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1')] },
      levels: [syncLevel('n1')],
    });
    const before = store.snapshot();
    const failure = new Error('boom');

    await expect(
      store.transaction(async (tx) => {
        await tx.upsert('sites', syncSite('s2'));
        await tx.delete('sites', 's1');
        await tx.replaceLevels([]);
        await tx.writeSyncState({ cursor: 'c1', lastPulledAt: T3 });
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(store.snapshot()).toEqual(before);
  });

  it('reads its own writes inside a transaction', async () => {
    const store = createMemoryLocalStore();

    const state = await store.transaction(async (tx) => {
      await tx.writeSyncState({ cursor: 'c1', lastPulledAt: T3 });
      return tx.readSyncState();
    });

    expect(state).toEqual({ cursor: 'c1', lastPulledAt: T3 });
  });

  it('runs transactions one at a time, in order, even after a failure', async () => {
    const store = createMemoryLocalStore();
    const log: string[] = [];
    const slow = (name: string, fail = false) =>
      store.transaction(async (tx) => {
        log.push(`${name} start`);
        // Yields to the other transactions, were they allowed to interleave.
        for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
        await tx.upsert('sites', syncSite(name));
        log.push(`${name} end`);
        if (fail) throw new Error(name);
      });

    const results = await Promise.allSettled([slow('a'), slow('b', true), slow('c')]);

    expect(log).toEqual(['a start', 'a end', 'b start', 'b end', 'c start', 'c end']);
    expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
    expect([...store.snapshot().tables.sites.keys()]).toEqual(['a', 'c']);
  });

  it('starts a transaction from the state the previous one committed', async () => {
    const store = createMemoryLocalStore();
    const first = store.transaction((tx) => tx.upsert('sites', syncSite('s1')));
    const second = store.transaction(async (tx) => {
      await tx.delete('sites', 's1');
      await tx.upsert('sites', syncSite('s2'));
    });

    await Promise.all([first, second]);

    expect([...store.snapshot().tables.sites.keys()]).toEqual(['s2']);
  });

  it('refuses a handle used after its transaction ended', async () => {
    const store = createMemoryLocalStore();
    let leaked: LocalStoreTransaction | undefined;

    await expect(
      store.transaction((tx) => {
        leaked = tx;
        return Promise.reject(new Error('boom'));
      }),
    ).rejects.toThrow('boom');

    if (leaked === undefined) throw new Error('The transaction never ran.');
    await expect(leaked.upsert('sites', syncSite('s1'))).rejects.toThrow(
      'The transaction has ended.',
    );
    await expect(leaked.readSyncState()).rejects.toThrow('The transaction has ended.');
    expect(store.snapshot().tables.sites.size).toBe(0);
  });

  it('refuses a handle used after its transaction committed', async () => {
    const store = createMemoryLocalStore();
    const leaked = await store.transaction((tx) => Promise.resolve(tx));

    await expect(leaked.replaceLevels([syncLevel('n1')])).rejects.toThrow(
      'The transaction has ended.',
    );
    expect(store.snapshot().levels).toEqual([]);
  });

  it('gives snapshots that later writes do not change', async () => {
    const store = createMemoryLocalStore();
    const before = store.snapshot();

    await store.transaction((tx) => tx.upsert('sites', syncSite('s1')));

    expect(before.tables.sites.size).toBe(0);
  });

  it('draws a new seq for every outbox write, never reused after a removal', async () => {
    const store = createMemoryLocalStore();

    const seqs = await store.transaction(async (tx) => {
      const first = await tx.putOutbox(write(siteChange('s1', null)));
      const removed = await tx.removeOutbox('s1', first);
      const again = await tx.putOutbox(write(siteChange('s1', null)));
      return { first, removed, again };
    });

    expect(seqs).toEqual({ first: 1, removed: true, again: 2 });
  });

  it('settles an outbox entry only while its seq is the one given', async () => {
    const store = createMemoryLocalStore();
    await store.transaction(async (tx) => {
      await tx.putOutbox(write(siteChange('s1', T1)));
      await tx.putOutbox(write(siteChange('s1', T1, { name: 'Newer' })));
    });

    const settled = await store.transaction(async (tx) => ({
      removed: await tx.removeOutbox('s1', 1),
      blocked: await tx.markOutboxBlocked('s1', 1, { kind: 'too-large' }),
    }));
    await store.transaction((tx) => tx.updateOutboxBase('s1', T3));

    expect(settled).toEqual({ removed: false, blocked: false });
    expect(store.snapshot().outbox).toEqual([
      outboxEntry(2, siteChange('s1', T3, { name: 'Newer' })),
    ]);
  });

  it('keeps conflict drafts, one per id', async () => {
    const store = createMemoryLocalStore();
    const draft = {
      id: 's1',
      change: siteChange('s1', T1),
      reason: 'conflict' as const,
      writtenAt: null,
      current: null,
    };

    await store.transaction(async (tx) => {
      await tx.putConflictDraft(draft);
      await tx.putConflictDraft({ ...draft, reason: 'stale-restore' });
      await tx.putConflictDraft({ ...draft, id: 's2' });
      await tx.removeConflictDraft('s2');
    });

    expect([...store.snapshot().conflictDrafts.values()]).toEqual([
      { ...draft, reason: 'stale-restore' },
    ]);
  });
  it('finds rows, entries and drafts whatever the case of the id given', async () => {
    const upper = '0193A1B2-C3D4-7E5F-8A9B-0C1D2E3F4A5B';
    const store = createMemoryLocalStore({
      tables: {
        sites: [syncSite('S1')],
        events: [syncEvent(upper, 'S1')],
        participations: [syncParticipation('p1', upper.toLowerCase())],
      },
    });

    const read = await store.transaction(async (tx) => {
      await tx.repointEvents('s1', 's2');
      await tx.putOutbox({ ...write(siteChange('s1', T1)), id: upper });
      await tx.putConflictDraft({
        id: upper,
        change: siteChange('s1', T1),
        reason: 'conflict',
        writtenAt: null,
        current: null,
      });
      await tx.removeConflictDraft(upper.toLowerCase());
      return {
        site: await tx.read('sites', 's1'),
        event: await tx.read('events', upper.toLowerCase()),
        entry: await tx.readOutbox(upper.toLowerCase()),
      };
    });
    await store.transaction((tx) => tx.delete('events', upper.toLowerCase()));

    expect(read.site?.id).toBe('S1');
    expect(read.event?.siteId).toBe('s2');
    expect(read.entry?.seq).toBe(1);
    const { tables, conflictDrafts } = store.snapshot();
    expect(tables.events.size).toBe(0);
    expect(tables.participations.size).toBe(0);
    expect(conflictDrafts.size).toBe(0);
  });

  it('marks an entry sent and sets its server copy, the sent mark only while its seq holds', async () => {
    const store = createMemoryLocalStore({
      outbox: [outboxEntry(1, siteChange('s1', T1)), outboxEntry(2, siteChange('s2', T1))],
    });
    const copy = { kind: 'site' as const, row: syncSite('s2', { updatedAt: T2 }) };

    const marked = await store.transaction(async (tx) => {
      const results = [await tx.markOutboxSent('S1', 1), await tx.markOutboxSent('s2', 1)];
      await tx.updateOutboxServerCopy('S2', copy);
      await tx.updateOutboxServerCopy('s9', null);
      return results;
    });

    expect(marked).toEqual([true, false]);
    expect(store.snapshot().outbox).toEqual([
      outboxEntry(1, siteChange('s1', T1), null, { sent: true }),
      outboxEntry(2, siteChange('s2', T1), null, { serverCopy: copy }),
    ]);
  });

  it('keeps every field of an entry put, but its blocked reason', async () => {
    const store = createMemoryLocalStore({
      outbox: [outboxEntry(1, siteChange('s1', T1), { kind: 'too-large' })],
    });

    await store.transaction((tx) =>
      tx.putOutbox({ ...write(siteChange('s1', T1)), sent: true, deleteAfterCreation: true }),
    );

    expect(store.snapshot().outbox).toEqual([
      outboxEntry(2, siteChange('s1', T1), null, { sent: true, deleteAfterCreation: true }),
    ]);
  });

  it('finds the participation of an event whatever the case of its id', async () => {
    const upper = '0193A1B2-C3D4-7E5F-8A9B-0C1D2E3F4A5B';
    const participation = syncParticipation('p1', upper);
    const store = createMemoryLocalStore({ tables: { participations: [participation] } });

    const found = await store.transaction(async (tx) => [
      await tx.readParticipationOf(upper.toLowerCase()),
      await tx.readParticipationOf('e9'),
    ]);

    expect(found).toEqual([participation, null]);
  });
});
