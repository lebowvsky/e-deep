import type { SyncLevel } from '@e-deep/shared';
import {
  INITIAL_SYNC_STATE,
  type LocalStore,
  type LocalStoreTransaction,
  type SyncRecordByTable,
  type SyncState,
  type SyncTable,
} from '../../sync';

type Tables = { [T in SyncTable]: Map<string, SyncRecordByTable[T]> };

/** The whole content of the fake base. */
export interface MemoryLocalState {
  tables: { [T in SyncTable]: ReadonlyMap<string, SyncRecordByTable[T]> };
  levels: readonly SyncLevel[];
  syncState: SyncState;
}

/** Rows to start from, e.g. local events of a site about to be merged. */
export interface MemoryLocalSeed {
  tables?: { [T in SyncTable]?: ReadonlyArray<SyncRecordByTable[T]> };
  levels?: readonly SyncLevel[];
  syncState?: SyncState;
}

export interface MemoryLocalStore extends LocalStore {
  /** A copy of the committed state: what a test asserts on. */
  snapshot(): MemoryLocalState;
}

function tablesOf(seed: MemoryLocalSeed['tables'] = {}): Tables {
  const byId = <R extends { id: string }>(rows: ReadonlyArray<R> = []) =>
    new Map(rows.map((row) => [row.id, row]));
  return {
    sites: byId(seed.sites),
    buddies: byId(seed.buddies),
    events: byId(seed.events),
    participations: byId(seed.participations),
  };
}

/** A copy of every table: rows are replaced, never mutated, so sharing them is safe. */
function copyTables(tables: Tables): Tables {
  return {
    sites: new Map(tables.sites),
    buddies: new Map(tables.buddies),
    events: new Map(tables.events),
    participations: new Map(tables.participations),
  };
}

interface MemoryState {
  tables: Tables;
  levels: readonly SyncLevel[];
  syncState: SyncState;
}

/** The writes of the local schema's cascades (`LocalStoreTransaction.delete`). */
function deleteRow(tables: Tables, table: SyncTable, id: string): void {
  tables[table].delete(id);
  if (table === 'events') {
    for (const participation of tables.participations.values()) {
      if (participation.eventId === id) tables.participations.delete(participation.id);
    }
  }
  if (table === 'buddies') {
    for (const participation of tables.participations.values()) {
      if (participation.buddyIds.includes(id)) {
        tables.participations.set(participation.id, {
          ...participation,
          buddyIds: participation.buddyIds.filter((buddyId) => buddyId !== id),
        });
      }
    }
  }
}

/**
 * A `LocalStore` in memory, for the tests of the protocol: each transaction works on a copy,
 * committed when `work` resolves and dropped when it rejects (a real rollback); transactions run
 * one at a time, and a handle used after its transaction ended throws.
 */
export function createMemoryLocalStore(seed: MemoryLocalSeed = {}): MemoryLocalStore {
  let committed: MemoryState = {
    tables: tablesOf(seed.tables),
    levels: seed.levels ?? [],
    syncState: seed.syncState ?? INITIAL_SYNC_STATE,
  };
  let queue: Promise<unknown> = Promise.resolve();

  async function run<T>(work: (tx: LocalStoreTransaction) => Promise<T>): Promise<T> {
    const draft: MemoryState = { ...committed, tables: copyTables(committed.tables) };
    let open = true;
    const write = (change: () => void): Promise<void> => {
      if (!open) return Promise.reject(new Error('The transaction has ended.'));
      change();
      return Promise.resolve();
    };
    const tx: LocalStoreTransaction = {
      upsert: (table, record) =>
        write(() => {
          draft.tables[table].set(record.id, record);
        }),
      delete: (table, id) => write(() => deleteRow(draft.tables, table, id)),
      repointEvents: (fromSiteId, toSiteId) =>
        write(() => {
          for (const event of draft.tables.events.values()) {
            if (event.siteId === fromSiteId) {
              draft.tables.events.set(event.id, { ...event, siteId: toSiteId });
            }
          }
        }),
      replaceLevels: (levels) =>
        write(() => {
          draft.levels = [...levels];
        }),
      readSyncState: () =>
        open
          ? Promise.resolve({ ...draft.syncState })
          : Promise.reject(new Error('The transaction has ended.')),
      writeSyncState: (state) =>
        write(() => {
          draft.syncState = { ...state };
        }),
    };
    try {
      const result = await work(tx);
      committed = draft;
      return result;
    } finally {
      open = false;
    }
  }

  return {
    transaction<T>(work: (tx: LocalStoreTransaction) => Promise<T>): Promise<T> {
      const result = queue.then(() => run(work));
      // The next transaction waits for this one, whatever its outcome.
      queue = result.catch(() => undefined);
      return result;
    },
    snapshot: () => ({
      tables: copyTables(committed.tables),
      levels: [...committed.levels],
      syncState: { ...committed.syncState },
    }),
  };
}
