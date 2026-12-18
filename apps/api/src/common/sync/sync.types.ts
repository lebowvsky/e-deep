import type { SyncInstant } from './sync-instant';

/** Fields every synchronised write carries besides its data (protocol fields, not columns: D-12). */
export interface SyncedWrite {
  /**
   * Last server `updated_at` seen by the client for this record, at the microsecond (D-41);
   * `null` for a creation.
   */
  readonly baseUpdatedAt: SyncInstant | null;
  /**
   * The intent only: the instant of a tombstone is the server's (D-42). A row deleted by this write
   * gets the server's `now`; a row already deleted keeps its `deleted_at`.
   */
  readonly deleted: boolean;
}

/** Outcome of a synchronised write: `rejected` keeps the server state (D-12 a), returned as `current`. */
export type SyncWriteResult<T> =
  | { readonly status: 'applied'; readonly current: T }
  | { readonly status: 'rejected'; readonly current: T };

/**
 * Opaque pull cursor on `(updated_at, id)`. `updatedAt` keeps the microsecond precision of
 * PostgreSQL (a JS `Date` would truncate it and make pages overlap).
 */
export interface SyncCursor {
  readonly updatedAt: SyncInstant;
  readonly id: string;
}

/** A pulled row with its instants read in SQL, at the microsecond (an entity's `Date` is not). */
export interface PulledItem<T> {
  readonly value: T;
  readonly updatedAt: SyncInstant;
  /** `null` for a live row. */
  readonly deletedAt: SyncInstant | null;
}

export interface PullPage<T> {
  readonly items: readonly PulledItem<T>[];
  /** `null` when this page is the last one. */
  readonly nextCursor: SyncCursor | null;
  /** Cursor of the last item of the page, even when the table is exhausted; `null` when empty. */
  readonly lastCursor: SyncCursor | null;
}
