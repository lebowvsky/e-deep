import type { SyncLevel } from '@e-deep/shared';
import {
  INITIAL_SYNC_STATE,
  sameSyncId,
  syncIdKey as key,
  withBaseUpdatedAt,
  type ConflictDraft,
  type LocalStore,
  type LocalStoreTransaction,
  type OutboxEntry,
  type SiteMerge,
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
  /** By increasing `seq`. */
  outbox: readonly OutboxEntry[];
  conflictDrafts: ReadonlyMap<string, ConflictDraft>;
  siteMerges: readonly SiteMerge[];
}

/** Rows to start from, e.g. local events of a site about to be merged. */
export interface MemoryLocalSeed {
  tables?: { [T in SyncTable]?: ReadonlyArray<SyncRecordByTable[T]> };
  levels?: readonly SyncLevel[];
  syncState?: SyncState;
  /** Entries as they are; the next `seq` drawn is above all of theirs. */
  outbox?: readonly OutboxEntry[];
  conflictDrafts?: readonly ConflictDraft[];
}

export interface MemoryLocalStore extends LocalStore {
  /** A copy of the committed state: what a test asserts on. */
  snapshot(): MemoryLocalState;
}

function tablesOf(seed: MemoryLocalSeed['tables'] = {}): Tables {
  const byId = <R extends { id: string }>(rows: ReadonlyArray<R> = []) =>
    new Map(rows.map((row) => [key(row.id), row]));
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
  outbox: Map<string, OutboxEntry>;
  conflictDrafts: Map<string, ConflictDraft>;
  siteMerges: Map<string, SiteMerge>;
  /** The last `seq` drawn. */
  seq: number;
}

/** A copy whose maps can be written without touching `state`'s. */
function copyState(state: MemoryState): MemoryState {
  return {
    ...state,
    tables: copyTables(state.tables),
    outbox: new Map(state.outbox),
    conflictDrafts: new Map(state.conflictDrafts),
    siteMerges: new Map(state.siteMerges),
  };
}

const bySeq = (entries: Iterable<OutboxEntry>): OutboxEntry[] =>
  [...entries].sort((left, right) => left.seq - right.seq);

/** The writes of the local schema's cascades (`LocalStoreTransaction.delete`). */
function deleteRow(tables: Tables, table: SyncTable, id: string): void {
  tables[table].delete(key(id));
  if (table === 'events') {
    for (const participation of tables.participations.values()) {
      if (sameSyncId(participation.eventId, id))
        tables.participations.delete(key(participation.id));
    }
  }
  if (table === 'buddies') {
    for (const participation of tables.participations.values()) {
      if (participation.buddyIds.some((buddyId) => sameSyncId(buddyId, id))) {
        tables.participations.set(key(participation.id), {
          ...participation,
          buddyIds: participation.buddyIds.filter((buddyId) => !sameSyncId(buddyId, id)),
        });
      }
    }
  }
}

/**
 * A `LocalStore` in memory, for the tests of the protocol: rows, entries and drafts keyed by
 * `syncIdKey` (ids compared without case, as the port asks); each transaction works on a copy,
 * committed when `work` resolves and dropped when it rejects (a real rollback); transactions run
 * one at a time, and a handle used after its transaction ended throws. `now` dates the entries.
 */
export function createMemoryLocalStore(
  seed: MemoryLocalSeed = {},
  now: () => number | null = () => null,
): MemoryLocalStore {
  const outbox = seed.outbox ?? [];
  let committed: MemoryState = {
    tables: tablesOf(seed.tables),
    levels: seed.levels ?? [],
    syncState: seed.syncState ?? INITIAL_SYNC_STATE,
    outbox: new Map(outbox.map((entry) => [key(entry.id), entry])),
    conflictDrafts: new Map((seed.conflictDrafts ?? []).map((draft) => [key(draft.id), draft])),
    siteMerges: new Map(),
    seq: Math.max(0, ...outbox.map(({ seq }) => seq)),
  };
  let queue: Promise<unknown> = Promise.resolve();

  async function run<T>(work: (tx: LocalStoreTransaction) => Promise<T>): Promise<T> {
    const draft = copyState(committed);
    let open = true;
    /** Runs `access` if the transaction is still open. */
    const within = <T>(access: () => T): Promise<T> =>
      open ? Promise.resolve(access()) : Promise.reject(new Error('The transaction has ended.'));
    const write = (change: () => void): Promise<void> => within(change);
    /** Runs `change` on the entry of `id` if its `seq` is still `seq`. */
    const ifSeq = (id: string, seq: number, change: (entry: OutboxEntry) => void) =>
      within(() => {
        const entry = draft.outbox.get(key(id));
        if (entry?.seq !== seq) return false;
        change(entry);
        return true;
      });
    const nextSeq = (): number => {
      draft.seq += 1;
      return draft.seq;
    };
    const tx: LocalStoreTransaction = {
      read: (table, id) => within(() => draft.tables[table].get(key(id)) ?? null),
      readParticipationOf: (eventId) =>
        within(
          () =>
            [...draft.tables.participations.values()].find((participation) =>
              sameSyncId(participation.eventId, eventId),
            ) ?? null,
        ),
      // The ids as the rows hold them, in their case.
      listIds: (table) => within(() => [...draft.tables[table].values()].map(({ id }) => id)),
      upsert: (table, record) =>
        write(() => {
          draft.tables[table].set(key(record.id), record);
        }),
      delete: (table, id) => write(() => deleteRow(draft.tables, table, id)),
      stampUpdatedAt: (table, id, updatedAt) =>
        write(() => {
          if (table === 'sites') {
            const site = draft.tables.sites.get(key(id));
            if (site !== undefined) draft.tables.sites.set(key(id), { ...site, updatedAt });
            return;
          }
          const event = draft.tables.events.get(key(id));
          if (event !== undefined) draft.tables.events.set(key(id), { ...event, updatedAt });
          for (const participation of draft.tables.participations.values()) {
            if (sameSyncId(participation.eventId, id)) {
              draft.tables.participations.set(key(participation.id), {
                ...participation,
                updatedAt,
              });
            }
          }
        }),
      repointEvents: (fromSiteId, toSiteId) =>
        write(() => {
          for (const event of draft.tables.events.values()) {
            if (sameSyncId(event.siteId, fromSiteId)) {
              draft.tables.events.set(key(event.id), { ...event, siteId: toSiteId });
            }
          }
        }),
      replaceLevels: (levels) =>
        write(() => {
          draft.levels = [...levels];
        }),
      readSyncState: () => within(() => ({ ...draft.syncState })),
      writeSyncState: (state) =>
        write(() => {
          draft.syncState = { ...state };
        }),
      readOutbox: (id) => within(() => draft.outbox.get(key(id)) ?? null),
      listOutbox: () => within(() => bySeq(draft.outbox.values())),
      putOutbox: (entry) =>
        within(() => {
          const seq = nextSeq();
          draft.outbox.set(key(entry.id), { ...entry, seq, blocked: null, writtenAt: now() });
          return seq;
        }),
      removeOutbox: (id, seq) => ifSeq(id, seq, () => draft.outbox.delete(key(id))),
      markOutboxBlocked: (id, seq, reason) =>
        ifSeq(id, seq, (entry) => draft.outbox.set(key(id), { ...entry, blocked: reason })),
      markOutboxSent: (id, seq) =>
        ifSeq(id, seq, (entry) => draft.outbox.set(key(id), { ...entry, sent: true })),
      updateOutboxBase: (id, baseUpdatedAt) =>
        write(() => {
          const entry = draft.outbox.get(key(id));
          if (entry === undefined) return;
          draft.outbox.set(key(id), {
            ...entry,
            change: withBaseUpdatedAt(entry.change, baseUpdatedAt),
          });
        }),
      updateOutboxServerCopy: (id, serverCopy) =>
        write(() => {
          const entry = draft.outbox.get(key(id));
          if (entry !== undefined) draft.outbox.set(key(id), { ...entry, serverCopy });
        }),
      listConflictDrafts: () => within(() => [...draft.conflictDrafts.values()]),
      putConflictDraft: (conflictDraft) =>
        write(() => {
          draft.conflictDrafts.set(key(conflictDraft.id), conflictDraft);
        }),
      removeConflictDraft: (id) =>
        write(() => {
          draft.conflictDrafts.delete(key(id));
        }),
      listSiteMerges: () => within(() => [...draft.siteMerges.values()]),
      putSiteMerge: (merge) =>
        write(() => {
          draft.siteMerges.set(key(merge.id), merge);
        }),
      removeSiteMerge: (id) =>
        write(() => {
          draft.siteMerges.delete(key(id));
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
      outbox: bySeq(committed.outbox.values()),
      conflictDrafts: new Map(committed.conflictDrafts),
      siteMerges: [...committed.siteMerges.values()],
    }),
  };
}
