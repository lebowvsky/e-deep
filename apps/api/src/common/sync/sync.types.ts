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
  readonly updatedAt: string;
  readonly id: string;
}

export interface PullPage<T> {
  readonly items: readonly T[];
  /** `null` when this page is the last one. */
  readonly nextCursor: SyncCursor | null;
}
