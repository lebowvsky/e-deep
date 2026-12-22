// One sync cycle of the mobile app (§2.4, §2.5): push, then pull; a full resync first on a device
// that never completed a pull, and whenever the server asks for one.
import type { SyncPullResponse } from '@e-deep/shared';
import { isApiHttpError } from '../http';
import type { LocalStore } from './localStore';
import { addPulledPage, EMPTY_PULL_SUMMARY, pullAll, type PullSummary } from './pull';
import { addPushSummaries, EMPTY_PUSH_SUMMARY, pushOutbox, type PushSummary } from './push';
import { fullResync, type ResyncSummary } from './rebase';
import type { SyncApi } from './syncApi';

/** What a cycle did, stages cut short included. */
export interface SyncCycleSummary {
  push: PushSummary;
  /** The pull of the cycle (`pullAll`); the full resync's pages are counted in `resync`. */
  pull: PullSummary;
  /** `null` when the cycle ran none. */
  resync: ResyncSummary | null;
}

/**
 * Why a cycle stopped, for the app to switch on (§2.5). The outbox is kept in every case; the
 * results and pages already received are applied.
 * - `client-outdated` (D-44): « Mise à jour requise ».
 * - `unauthenticated` (`401`): the sign-in screen, data and outbox hidden but kept. After signing
 *   in again the app checks that `/me` names the same diver before the next cycle.
 * - `consent-required` (`403`): the native re-consent, then a new cycle.
 * - `onboarding-required` (`403`): a message and a link to the web.
 * - `throttled` (`429`): a new cycle after `retryAfterS` seconds, when the answer gave them.
 */
export type SyncCycleStop =
  | { kind: 'client-outdated' }
  | { kind: 'unauthenticated' }
  | { kind: 'consent-required' }
  | { kind: 'onboarding-required' }
  | { kind: 'throttled'; retryAfterS: number | undefined };

export type SyncCycleOutcome = ({ kind: 'completed' } | SyncCycleStop) & {
  summary: SyncCycleSummary;
};

export interface SyncCycleOptions {
  api: SyncApi;
  store: LocalStore;
  /** Rows per pulled page; the server's default when left out. */
  limit?: number | undefined;
  /** Called with each pulled page once it is applied, full resync included (progress). */
  onPage?: ((page: SyncPullResponse) => void) | undefined;
}

/** The stop an error of the API means, `null` for any other error. */
function stopOf(error: unknown): SyncCycleStop | null {
  if (isApiHttpError(error, 409, 'client-outdated')) return { kind: 'client-outdated' };
  if (isApiHttpError(error, 401)) return { kind: 'unauthenticated' };
  if (isApiHttpError(error, 403, 'consent-required')) return { kind: 'consent-required' };
  if (isApiHttpError(error, 403, 'onboarding-required')) return { kind: 'onboarding-required' };
  if (isApiHttpError(error, 429)) return { kind: 'throttled', retryAfterS: error.retryAfterS };
  return null;
}

const isFullSyncRequired = (error: unknown): boolean =>
  isApiHttpError(error, 409, 'full-sync-required');

/**
 * One sync cycle (§2.4): a full resync first when no pull ever completed (first connection, or a
 * resync cut short), then the outbox pushed, then every page pulled. A `409 full-sync-required`,
 * of the push or the pull, runs the full resync and then the push again; a second one in the same
 * cycle is an error. Each batch and each page is applied in its own local transaction, so a stop
 * keeps what was received before it.
 *
 * The app runs one cycle at a time, under the session of the diver the local base belongs to.
 *
 * @throws any error that is not a stop of `SyncCycleStop` (network, timeout, `400`, an answer that
 *   breaks the contract, a local transaction that failed), as is.
 */
export async function syncCycle({
  api,
  store,
  limit,
  onPage,
}: SyncCycleOptions): Promise<SyncCycleOutcome> {
  const summary: SyncCycleSummary = {
    push: EMPTY_PUSH_SUMMARY,
    pull: EMPTY_PULL_SUMMARY,
    resync: null,
  };

  /** The full resync; a stop of `client-outdated` when the server refuses this client. */
  const resync = async (): Promise<SyncCycleStop | null> => {
    if (summary.resync !== null) {
      throw new Error('The server asked for a second full resync in one cycle.');
    }
    const progress: ResyncSummary = { pull: EMPTY_PULL_SUMMARY, deleted: 0, abandoned: [] };
    summary.resync = progress;
    const outcome = await fullResync({
      api,
      store,
      limit,
      onPage: (page, counts) => {
        progress.pull = addPulledPage(progress.pull, counts);
        onPage?.(page);
      },
    });
    summary.resync = outcome.summary;
    return outcome.kind === 'client-outdated' ? { kind: 'client-outdated' } : null;
  };

  const push = async (): Promise<void> => {
    const { lastPulledAt } = await store.transaction((tx) => tx.readSyncState());
    if (lastPulledAt === null) throw new Error('The push needs a completed pull first.');
    await pushOutbox({
      api,
      store,
      lastPulledAt,
      onBatch: (batch) => {
        summary.push = addPushSummaries(summary.push, batch);
      },
    });
  };

  /** The push; on `full-sync-required`, the full resync and the push again. */
  const pushOrResync = async (): Promise<SyncCycleStop | null> => {
    try {
      await push();
      return null;
    } catch (error) {
      if (!isFullSyncRequired(error)) throw error;
    }
    const stop = await resync();
    if (stop !== null) return stop;
    await push();
    return null;
  };

  const run = async (): Promise<SyncCycleStop | null> => {
    const { lastPulledAt } = await store.transaction((tx) => tx.readSyncState());
    if (lastPulledAt === null) {
      const stop = await resync();
      if (stop !== null) return stop;
    }
    const pushStop = await pushOrResync();
    if (pushStop !== null) return pushStop;

    const pulled = await pullAll({
      api,
      store,
      limit,
      onPage: (page, counts) => {
        summary.pull = addPulledPage(summary.pull, counts);
        onPage?.(page);
      },
    });
    switch (pulled.kind) {
      case 'completed':
        return null;
      case 'client-outdated':
        return { kind: 'client-outdated' };
      case 'full-sync-required': {
        const stop = await resync();
        if (stop !== null) return stop;
        await push();
        return null;
      }
    }
  };

  try {
    const stop = await run();
    return { ...(stop ?? { kind: 'completed' }), summary };
  } catch (error) {
    const stop = stopOf(error);
    if (stop === null) throw error;
    return { ...stop, summary };
  }
}
