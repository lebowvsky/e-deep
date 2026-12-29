import type { SyncPullResponse } from '@e-deep/shared';
import { isApiHttpError } from '../http';
import { applyPage, type AppliedPageCounts } from './applyPage';
import type { LocalStore } from './localStore';
import type { SyncApi } from './syncApi';

/** What a pull session did, pages applied before a stop included. */
export interface PullSummary {
  pages: number;
  upserted: number;
  deleted: number;
  /** Rows left as they were because the outbox holds a local version. */
  held: number;
  levelsReplaced: boolean;
}

/**
 * Why a pull stopped before its last page, for the caller to switch on:
 * - `full-sync-required`: the retained cursor is older than the purge horizon; `fullResync`
 *   (`./rebase`) handles it, this function only reports it.
 * - `client-outdated` (D-44): the app shows « Mise à jour requise » and keeps its queue.
 */
export type PullStopReason = 'full-sync-required' | 'client-outdated';

export type PullOutcome =
  { kind: 'completed'; summary: PullSummary } | { kind: PullStopReason; summary: PullSummary };

export interface PullAllOptions {
  api: SyncApi;
  store: LocalStore;
  /** Rows per page; the server's default when left out. */
  limit?: number | undefined;
  /**
   * `false`: the last page does not retain the state of the next cycle, the caller writes it
   * (the full resync, in the transaction of its rebase). `true` by default.
   */
  retainState?: boolean | undefined;
  /** Called with each page once it is applied, and what it changed. */
  onPage?: ((page: SyncPullResponse, counts: AppliedPageCounts) => void) | undefined;
}

export const EMPTY_PULL_SUMMARY: PullSummary = {
  pages: 0,
  upserted: 0,
  deleted: 0,
  held: 0,
  levelsReplaced: false,
};

const STOP_REASONS: readonly PullStopReason[] = ['full-sync-required', 'client-outdated'];

/** The stop reason a `409` carries, `null` for any other error. */
function stopReasonOf(error: unknown): PullStopReason | null {
  return STOP_REASONS.find((reason) => isApiHttpError(error, 409, reason)) ?? null;
}

/** `summary` with one more page, of `counts`. */
export function addPulledPage(summary: PullSummary, counts: AppliedPageCounts): PullSummary {
  return {
    pages: summary.pages + 1,
    upserted: summary.upserted + counts.upserted,
    deleted: summary.deleted + counts.deleted,
    held: summary.held + counts.held,
    levelsReplaced: summary.levelsReplaced || counts.levelsReplaced,
  };
}

/**
 * One pull session (D-40, §2.4): from the retained cursor, every page until `hasMore: false`, each
 * applied in its own local transaction; the cursor of the next session is retained with the last
 * page only. A `409 full-sync-required` or `client-outdated` ends the session with that outcome;
 * any other error (network, timeout, `400`, `401`, `403`, `429` with its `retryAfterS`, an
 * invalid page, a local transaction that failed) is thrown as is. In both cases the pages already
 * applied stay, and the next session starts again from the retained cursor.
 */
export async function pullAll({
  api,
  store,
  limit,
  retainState = true,
  onPage,
}: PullAllOptions): Promise<PullOutcome> {
  const { cursor: startCursor } = await store.transaction((tx) => tx.readSyncState());
  let cursor = startCursor;
  let summary = EMPTY_PULL_SUMMARY;
  let hasMore = true;

  while (hasMore) {
    let page: SyncPullResponse;
    try {
      page = await api.pull({ cursor, limit });
    } catch (error) {
      const reason = stopReasonOf(error);
      if (reason === null) throw error;
      return { kind: reason, summary };
    }
    const counts = await applyPage(store, page, { retainState, startCursor });
    summary = addPulledPage(summary, counts);
    onPage?.(page, counts);
    cursor = page.nextCursor;
    hasMore = page.hasMore;
  }
  return { kind: 'completed', summary };
}
