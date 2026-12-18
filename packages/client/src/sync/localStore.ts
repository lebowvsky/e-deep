// The local database of the mobile app, as the sync protocol sees it (§2.4): a port, whose
// expo-sqlite adapter lives in the app and whose fake in memory (`../testing`) runs the protocol
// in Vitest. No SQL here. Pull side only (lot 3b): the outbox and its rebase join it at lot 3c.
import type {
  SyncBuddyRecord,
  SyncEventRecord,
  SyncLevel,
  SyncParticipationRecord,
  SyncSiteRecord,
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
 * The writes of one local transaction. Every method is idempotent: the same call twice leaves the
 * same state, which lets a page be applied again after a crash.
 */
export interface LocalStoreTransaction {
  /** Inserts the record, or replaces the row of the same id with it. */
  upsert<T extends SyncTable>(table: T, record: SyncRecordByTable[T]): Promise<void>;
  /**
   * Removes the row of `id`, a no-op when there is none. The local schema cascades: removing an
   * event removes its participations (their tombstones may only come on a later page), removing
   * a buddy removes it from the `buddyIds` of the participations that name it.
   */
  delete(table: SyncTable, id: string): Promise<void>;
  /** Moves every local event of `fromSiteId` to `toSiteId` (a merge on the server, RG-35). */
  repointEvents(fromSiteId: string, toSiteId: string): Promise<void>;
  /** Replaces the whole list of certification levels, inactive ones included. */
  replaceLevels(levels: readonly SyncLevel[]): Promise<void>;
  /** The state retained by the last completed pull; the initial state before any. */
  readSyncState(): Promise<SyncState>;
  writeSyncState(state: SyncState): Promise<void>;
}

export interface LocalStore {
  /**
   * Runs `work` in one transaction: everything it wrote is committed when it resolves, nothing
   * when it rejects (the rejection is passed on). Transactions never interleave.
   */
  transaction<T>(work: (tx: LocalStoreTransaction) => Promise<T>): Promise<T>;
}
