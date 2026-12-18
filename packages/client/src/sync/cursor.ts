// What a device retains of its pulls (D-40, §2.4), and when. Between the pages of one session the
// cursor lives in memory only: a session cut short restarts from the retained state, and its
// pages already applied are simply applied again (the writes are idempotent).
import type { SyncInstant, SyncPullResponse } from '@e-deep/shared';

/** The base of the next sync cycle. */
export interface SyncState {
  /** Opaque cursor of the last completed pull; `null` before the first one (full pull). */
  cursor: string | null;
  /** `serverTime` of that pull: the `lastPulledAt` of the next push (D-41). */
  lastPulledAt: SyncInstant | null;
}

/** A device that never pulled: the next pull starts without a cursor. */
export const INITIAL_SYNC_STATE: SyncState = { cursor: null, lastPulledAt: null };

/**
 * The state to retain once `page` is applied: only at the last page of a session
 * (`hasMore: false`), `null` while more pages follow.
 */
export function retainedStateAfter(
  page: Pick<SyncPullResponse, 'hasMore' | 'nextCursor' | 'serverTime'>,
): SyncState | null {
  return page.hasMore ? null : { cursor: page.nextCursor, lastPulledAt: page.serverTime };
}
