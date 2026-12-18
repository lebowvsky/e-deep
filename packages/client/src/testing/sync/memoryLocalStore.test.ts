import { describe, expect, it } from 'vitest';
import type { LocalStoreTransaction } from '../../sync';
import { createMemoryLocalStore } from './memoryLocalStore';
import { T3, syncLevel, syncSite } from './syncFixtures';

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
});
