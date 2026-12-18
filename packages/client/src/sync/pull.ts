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
  levelsReplaced: boolean;
}

/**
 * Why a pull stopped before its last page, for the caller to switch on:
 * - `full-sync-required`: the retained cursor is older than the purge horizon. Lot 3c runs the
 *   full pull (no cursor, local rows absent from it deleted unless the outbox holds them) and then
 *   rebases the outbox (§2.4); this function only reports it.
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
}

const EMPTY_SUMMARY: PullSummary = { pages: 0, upserted: 0, deleted: 0, levelsReplaced: false };

const STOP_REASONS: readonly PullStopReason[] = ['full-sync-required', 'client-outdated'];

/** The stop reason a `409` carries, `null` for any other error. */
function stopReasonOf(error: unknown): PullStopReason | null {
  return STOP_REASONS.find((reason) => isApiHttpError(error, 409, reason)) ?? null;
}

function addPage(summary: PullSummary, counts: AppliedPageCounts): PullSummary {
  return {
    pages: summary.pages + 1,
    upserted: summary.upserted + counts.upserted,
    deleted: summary.deleted + counts.deleted,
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
export async function pullAll({ api, store, limit }: PullAllOptions): Promise<PullOutcome> {
  let { cursor } = await store.transaction((tx) => tx.readSyncState());
  let summary = EMPTY_SUMMARY;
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
    summary = addPage(summary, await applyPage(store, page));
    cursor = page.nextCursor;
    hasMore = page.hasMore;
  }
  return { kind: 'completed', summary };
}
