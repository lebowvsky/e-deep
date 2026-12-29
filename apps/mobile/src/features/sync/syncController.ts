// When a sync cycle runs and what is known of it, without React. The protocol is `syncCycle`
// (@e-deep/client/sync); nothing here is logged, nor kept beyond the counters shown.
import { ApiError } from '@e-deep/client/http';
import { createHttpSyncApi, syncCycle } from '@e-deep/client/sync';

import { accountStepOf } from '@/features/auth/api/sessionMe';
import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import type { CheckedSession } from '@/features/auth/session/sessionService';
import { createAppApiClient } from '@/shared/lib/apiClient/apiClient';
import { readToken } from '@/shared/lib/secureStore/secureStore';

/** A page holds up to 500 rows: slower than the other calls on a poor network. */
export const SYNC_TIMEOUT_MS = 30_000;

/** Why the last cycle did not complete; the log already on the device stays readable. */
export type SyncIssue =
  /** No usable answer from the API: the next cycle may work. */
  | 'unreachable'
  /** The API asks for something first (`accountStepOf`): its screen takes the place of the log. */
  | 'account-step'
  /** The API no longer speaks this version of the protocol: the app must be updated. */
  | 'client-outdated'
  /** Too many calls: automatic cycles wait for the delay the API gave. */
  | 'throttled'
  /** Anything else: device storage, an answer off contract. */
  | 'failed';

export interface SyncSnapshot {
  isRunning: boolean;
  /** Dives received by the running, or last, cycle. */
  receivedDives: number;
  /**
   * The whole log was downloaded once: only then may it be shown, even if a later full resync is cut
   * short. `undefined`: not read yet.
   */
  hasLog: boolean | undefined;
  /** Server time of the last completed pull; `null` without one, or while a full resync runs. */
  lastPulledAt: string | null;
  issue: SyncIssue | null;
}

/**
 * `automatic`: launch, sign-in, return to the foreground. `manual`: the diver asked. `write`: a local
 * write to send, which waits like an automatic one after a 429.
 */
export type SyncTrigger = 'automatic' | 'manual' | 'write';

export type SyncSession = Pick<
  SignedInSession,
  'store' | 'downloadMark' | 'check' | 'requireStep' | 'onUnauthenticated'
>;

export interface SyncController {
  getSnapshot: () => SyncSnapshot;
  subscribe: (listener: () => void) => () => void;
  /** Runs a cycle, or joins the one running. Never rejects: the outcome is in the snapshot. */
  run: (session: SyncSession, trigger: SyncTrigger) => Promise<void>;
  /** What is left of the wait a 429 asked for, 0 without one. */
  throttledForMs: () => number;
}

const INITIAL: SyncSnapshot = {
  isRunning: false,
  receivedDives: 0,
  hasLog: undefined,
  lastPulledAt: null,
  issue: null,
};

/** Read before and after each cycle: the mark is thus written before a full resync can reset the state. */
async function readLogState({
  store,
  downloadMark,
}: SyncSession): Promise<Pick<SyncSnapshot, 'hasLog' | 'lastPulledAt'>> {
  const { lastPulledAt } = await store.transaction((tx) => tx.readSyncState());
  if (lastPulledAt !== null) await downloadMark.write();
  return { hasLog: lastPulledAt !== null || (await downloadMark.read()), lastPulledAt };
}

/** The wait after a 429 that gives none. */
const DEFAULT_RETRY_AFTER_S = 60;
/** The shortest one: a cycle follows by itself, which must never loop on « 0 ». */
const MIN_RETRY_AFTER_S = 1;
/** Up to about a minute between two automatic cycles. */
const MAX_THROTTLE_DOUBLINGS = 6;

function issueOf(error: unknown): SyncIssue {
  if (!(error instanceof ApiError)) return 'failed';
  if (error.kind === 'network' || error.kind === 'timeout') return 'unreachable';
  return (error.status ?? 0) >= 500 ? 'unreachable' : 'failed';
}

/** One controller per signed-in session. */
export function createSyncController(now: () => number = Date.now): SyncController {
  const listeners = new Set<() => void>();
  let snapshot = INITIAL;
  let running: Promise<void> | null = null;
  // Back in the foreground during a cycle: the system may have cut its requests in the background.
  let askedMeanwhile = false;
  // Written during a cycle, whose push may have passed: another one follows.
  let writtenMeanwhile = false;
  let throttledUntil = 0;
  let throttlesInARow = 0;

  const publish = (change: Partial<SyncSnapshot>) => {
    snapshot = { ...snapshot, ...change };
    for (const listener of listeners) listener();
  };

  const throttle = (retryAfterS = DEFAULT_RETRY_AFTER_S): SyncIssue => {
    // A server that goes on refusing is asked less and less often, whatever it says.
    const leastS = MIN_RETRY_AFTER_S * 2 ** Math.min(throttlesInARow, MAX_THROTTLE_DOUBLINGS);
    throttlesInARow += 1;
    throttledUntil = now() + Math.max(retryAfterS, leastS) * 1000;
    return 'throttled';
  };

  /** Why a check does not let a cycle go on. */
  const unverified = (checked: CheckedSession): SyncIssue | null => {
    switch (checked.status) {
      case 'throttled':
        return throttle(checked.retryAfterS);
      case 'unreachable':
        return 'unreachable';
      case 'verified':
        // Nothing asked any more: done meanwhile, the next cycle goes through.
        return accountStepOf(checked.me) === null ? 'failed' : 'account-step';
      case 'session-ended':
      case 'other-diver':
        return null;
    }
  };

  /** One cycle; `null` when it completed, or when the session ended (its screens are left). */
  const attempt = async (session: SyncSession): Promise<SyncIssue | null> => {
    publish({ receivedDives: 0, ...(await readLogState(session)) });
    // Asked before every cycle: another diver's rows must never reach this database.
    const checked = await session.check();
    if (checked.status !== 'verified' || accountStepOf(checked.me) !== null) {
      return unverified(checked);
    }

    const token = await readToken();
    if (token === null) {
      session.onUnauthenticated();
      return null;
    }
    const client = createAppApiClient({
      token,
      timeoutMs: SYNC_TIMEOUT_MS,
      onUnauthenticated: session.onUnauthenticated,
    });
    const outcome = await syncCycle({
      api: createHttpSyncApi(client),
      store: session.store,
      onPage: (page) => {
        const dives = page.events.filter((event) => event.deletedAt === null).length;
        if (dives > 0) publish({ receivedDives: snapshot.receivedDives + dives });
      },
    });
    switch (outcome.kind) {
      case 'completed':
      case 'unauthenticated':
        return null;
      case 'consent-required':
      case 'onboarding-required':
        // Asked since the check: the log is left at once, whatever the next check gets.
        await session.requireStep(
          outcome.kind === 'consent-required' ? 'consent-required' : 'profile-required',
        );
        return unverified(await session.check());
      case 'client-outdated':
        return 'client-outdated';
      case 'throttled':
        return throttle(outcome.retryAfterS);
    }
  };

  const settle = (session: SyncSession): Promise<SyncIssue | null> =>
    attempt(session).catch(issueOf);

  const cycle = async (session: SyncSession): Promise<void> => {
    publish({ isRunning: true, issue: null });
    let issue: SyncIssue | null;
    let logState: Partial<SyncSnapshot>;
    do {
      askedMeanwhile = false;
      writtenMeanwhile = false;
      issue = await settle(session);
      if (issue === 'unreachable' && askedMeanwhile) issue = await settle(session);
      logState = await readLogState(session).catch(() => ({}));
      // Nothing is awaited between this test and the end of the cycle: no write is missed.
      // Asked again while the API was waiting for the diver: they may have just agreed.
    } while ((writtenMeanwhile && issue === null) || (askedMeanwhile && issue === 'account-step'));
    if (issue !== 'throttled') throttlesInARow = 0;
    running = null;
    publish({ isRunning: false, issue, ...logState });
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    run: (session, trigger) => {
      if (running !== null) {
        if (trigger === 'write') writtenMeanwhile = true;
        else askedMeanwhile = true;
        return running;
      }
      if (trigger !== 'manual' && now() < throttledUntil) return Promise.resolve();
      running = cycle(session);
      return running;
    },
    throttledForMs: () => Math.max(0, throttledUntil - now()),
  };
}
