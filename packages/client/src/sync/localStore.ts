// The local database of the mobile app, as the sync protocol sees it (§2.4): a port, whose
// expo-sqlite adapter lives in the app and whose fake in memory (`../testing`) runs the protocol
// in Vitest. No SQL here. The pulled tables (lot 3b), the outbox and the conflict drafts (lot 3c).
import type {
  ApiFieldErrors,
  SyncBuddyRecord,
  SyncChange,
  SyncEventRecord,
  SyncInstant,
  SyncLevel,
  SyncParticipationRecord,
  SyncRecord,
  SyncRecordFailureCode,
  SyncSiteRecord,
  SyncSiteTombstone,
  SyncTombstone,
} from '@e-deep/shared';
import type { SyncState } from './cursor';

/** The synchronised tables, in the order of their foreign keys (D-03, D-40). */
export type SyncTable = 'sites' | 'buddies' | 'events' | 'participations';

/** The live record each table keeps, as the pull serves it. */
export interface SyncRecordByTable {
  sites: SyncSiteRecord;
  buddies: SyncBuddyRecord;
  events: SyncEventRecord;
  participations: SyncParticipationRecord;
}

/**
 * Why an outbox entry is not pushed any more: the server refused it in a way that sending it again
 * unchanged cannot change (§2.4, owner's decision of lot 3c).
 * - `invalid`: `fieldErrors` keyed by their path in the record (`participation.maxDepthM`; the
 *   `changes.N.record.` prefix of the push removed).
 * - `failed`: the business code of the push (`identifier-conflict`, `invalid-reference`…).
 * - `too-large`: the change alone is over the size of a push body; never sent.
 */
export type OutboxBlockReason =
  | { kind: 'invalid'; fieldErrors: ApiFieldErrors }
  | { kind: 'failed'; code: SyncRecordFailureCode }
  | { kind: 'too-large' };

/**
 * The server's version of a dive, as the pull serves it, part by part: `null` for a part not served
 * yet (the event and the participation of a dive may come on two pages). Complete when both parts
 * are known, or when the event is a tombstone (its participation goes with it).
 */
export interface DiveServerCopy {
  kind: 'dive';
  event: SyncEventRecord | SyncTombstone | null;
  participation: SyncParticipationRecord | SyncTombstone | null;
}

/**
 * The server's version of the record an outbox entry edits, as last known: what abandoning the
 * entry restores locally (`abandonLocalWrite`).
 * - `null`: a creation no pull ever served. Abandoning it removes its local rows; if the server
 *   did take it (an answer lost on the way), the next pull serves it, its row being past the cursor.
 * - `site`, `dive`: the rows the pull served last, tombstones included.
 * - `unknown`: the server holds a version the client cannot rebuild as a pull record (a version
 *   rewritten during its push, then applied: the server took the sent change, not a pull record).
 *   Abandoning it resets the retained state: the next cycle runs a full resync.
 */
export type OutboxServerCopy =
  | { kind: 'site'; row: SyncSiteRecord | SyncSiteTombstone }
  | DiveServerCopy
  | { kind: 'unknown' }
  | null;

/**
 * A local write not yet accepted by the server. One entry per record, keyed by the record's id:
 * the site's id for a `site`, the event's id for a `dive` and a `dive-delete` (ids are UUIDs drawn
 * by the client, unique across tables). The latest local write replaces the previous one.
 */
export interface OutboxEntry {
  /** `outboxIdOf` its change: in lower case. */
  id: string;
  /**
   * Increases with every replacement of the entry, across the whole outbox (a removed and created
   * again entry never gets back an older value): the results of a push only settle the entry they
   * were sent for.
   */
  seq: number;
  /** As the next push sends it, `baseUpdatedAt` included. */
  change: SyncChange;
  /** `null`: pushed with the next batch; otherwise left out until the diver edits or abandons it. */
  blocked: OutboxBlockReason | null;
  /**
   * Taken from the local rows at the first local write of the record, kept by the writes that
   * replace the entry, refreshed by the pull when it skips a row the entry holds.
   */
  serverCopy: OutboxServerCopy;
  /**
   * Whether a version of the entry was handed to a push (marked before the call): a creation sent
   * may have reached the server even without an answer. Kept by the writes that replace the entry.
   */
  sent: boolean;
  /**
   * The diver deleted a dive whose creation was sent but not settled (`recordDiveDelete`): `change`
   * is that creation, sent again (an idempotent replay, or the creation itself if it never
   * arrived); its result gives the base of the `dive-delete` that replaces it, or tells that the
   * server has no such dive (the entry goes).
   */
  deleteAfterCreation: boolean;
  /**
   * When `putOutbox` wrote it, on the clock of the device (epoch milliseconds), only ever shown to
   * the diver: the protocol compares server instants. `null`: written before it was kept.
   */
  writtenAt: number | null;
}

/** What `LocalStoreTransaction.putOutbox` writes: the store draws `seq` and dates the entry. */
export type OutboxWrite = Omit<OutboxEntry, 'seq' | 'blocked' | 'writtenAt'>;

/** A reject that leaves the diver a choice between the local and the server version (§2.4). */
/**
 * `purged`: a full resync found that the server no longer has the dive at all (`rebaseOutbox`). The
 * others are the answers of the push.
 */
export type ConflictReason = 'conflict' | 'stale-restore' | 'purged';

/**
 * The local version of a record the server refused, kept until the diver chooses (§2.4). The
 * server version (`current`) is already applied to the local tables. One draft per record id.
 */
export interface ConflictDraft {
  /** The record's id, keyed like the outbox (the event's id for a dive). */
  id: string;
  /** The local version, as it was pushed or rewritten since. */
  change: SyncChange;
  reason: ConflictReason;
  /** The server state the push answered with; `null` when it sent none. */
  current: SyncRecord | null;
  /** Of the entry it comes from (`OutboxEntry.writtenAt`). */
  writtenAt: number | null;
}

/** A site of the device merged into another on the server, until the diver has read it. */
export interface SiteMerge {
  /** Of the site that is gone. */
  id: string;
  /** Its name, which no row holds any more. */
  name: string;
  intoId: string;
}

/** The tables whose rows carry the `updatedAt` an outbox entry is based on. */
export type StampedTable = 'sites' | 'events';

/**
 * The reads and writes of one local transaction. Every write is idempotent unless stated
 * otherwise: the same call twice leaves the same state, which lets a page be applied again after a
 * crash. Ids are compared without case (`syncIdKey`): rows, outbox entries and drafts are found,
 * and foreign keys matched, whatever the case of the id given.
 */
export interface LocalStoreTransaction {
  /** The row of `id`, `null` when there is none. */
  read<T extends SyncTable>(table: T, id: string): Promise<SyncRecordByTable[T] | null>;
  /** The participation of the event `eventId` (one per dive of the diver), `null` when none. */
  readParticipationOf(eventId: string): Promise<SyncParticipationRecord | null>;
  /** The id of every row of `table`, in no particular order (the full resync). */
  listIds(table: SyncTable): Promise<string[]>;
  /** Inserts the record, or replaces the row of the same id with it. */
  upsert<T extends SyncTable>(table: T, record: SyncRecordByTable[T]): Promise<void>;
  /**
   * Removes the row of `id`, a no-op when there is none. The local schema cascades: removing an
   * event removes its participations (their tombstones may only come on a later page), removing
   * a buddy removes it from the `buddyIds` of the participations that name it.
   */
  delete(table: SyncTable, id: string): Promise<void>;
  /**
   * Sets the `updatedAt` of a row to the server's, once a push applied it: a site, or an event and
   * its participations (a dive's base is the latest of both, D-41). A no-op when there is no row.
   */
  stampUpdatedAt(table: StampedTable, id: string, updatedAt: SyncInstant): Promise<void>;
  /** Moves every local event of `fromSiteId` to `toSiteId` (a merge on the server, RG-35). */
  repointEvents(fromSiteId: string, toSiteId: string): Promise<void>;
  /** Replaces the whole list of certification levels, inactive ones included. */
  replaceLevels(levels: readonly SyncLevel[]): Promise<void>;
  /** The state retained by the last completed pull; the initial state before any. */
  readSyncState(): Promise<SyncState>;
  writeSyncState(state: SyncState): Promise<void>;

  /** The entry of `id`, `null` when there is none. */
  readOutbox(id: string): Promise<OutboxEntry | null>;
  /** Every entry, blocked ones included, by increasing `seq` (the order of the local writes). */
  listOutbox(): Promise<OutboxEntry[]>;
  /**
   * Creates the entry of `entry.id`, or replaces it: stored as given, `blocked` cleared, a new
   * `seq` (greater than any given before) returned. Not idempotent: each call is a new write.
   */
  putOutbox(entry: OutboxWrite): Promise<number>;
  /** Removes the entry of `id` if its `seq` is still `seq`; tells whether it did. */
  removeOutbox(id: string, seq: number): Promise<boolean>;
  /** Blocks the entry of `id` with `reason` if its `seq` is still `seq`; tells whether it did. */
  markOutboxBlocked(id: string, seq: number, reason: OutboxBlockReason): Promise<boolean>;
  /**
   * Sets `sent` on the entry of `id` if its `seq` is still `seq` (before the push that sends it);
   * tells whether it did.
   */
  markOutboxSent(id: string, seq: number): Promise<boolean>;
  /**
   * Sets the `baseUpdatedAt` of the entry of `id` (`withBaseUpdatedAt`), whatever its `seq`, and
   * keeps its `seq` and `blocked`: a local write made while its previous version was being pushed
   * now builds on the server's version of it. A no-op when there is no entry.
   */
  updateOutboxBase(id: string, baseUpdatedAt: SyncInstant): Promise<void>;
  /**
   * Sets the `serverCopy` of the entry of `id`, whatever its `seq`, and keeps the rest of it (the
   * pull serving a row the entry holds, a push applying a version rewritten since). A no-op when
   * there is no entry.
   */
  updateOutboxServerCopy(id: string, serverCopy: OutboxServerCopy): Promise<void>;

  /** Every conflict draft, in no particular order. */
  listConflictDrafts(): Promise<ConflictDraft[]>;
  /** Creates the draft of `draft.id`, or replaces it. */
  putConflictDraft(draft: ConflictDraft): Promise<void>;
  /** Removes the draft of `id`, a no-op when there is none. */
  removeConflictDraft(id: string): Promise<void>;

  /** Every merge still to be told, the oldest first. */
  listSiteMerges(): Promise<SiteMerge[]>;
  /** Creates the merge of `merge.id`, or replaces it in its place. */
  putSiteMerge(merge: SiteMerge): Promise<void>;
  /** Removes the merge of `id`, a no-op when there is none. */
  removeSiteMerge(id: string): Promise<void>;
}

export interface LocalStore {
  /**
   * Runs `work` in one transaction: everything it wrote is committed when it resolves, nothing
   * when it rejects (the rejection is passed on). Transactions never interleave.
   */
  transaction<T>(work: (tx: LocalStoreTransaction) => Promise<T>): Promise<T>;
}
