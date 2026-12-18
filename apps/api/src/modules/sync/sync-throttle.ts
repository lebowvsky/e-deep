import { TooManyAttemptsError } from '../../common/errors/domain-errors';
import { TokenBuckets, type BucketRule } from '../../common/rate-limit/token-buckets';
import type { MonotonicClock } from '../../common/time/clock';

/** Pull (D54): a burst of 60 pages, then one per second. */
export const SYNC_PULL_RULE: BucketRule = { capacity: 60, refillIntervalMs: 1_000 };

/** Most buckets kept in memory (one per active mobile session). */
export const SYNC_THROTTLE_MAX_KEYS = 100_000;

export interface SyncThrottleOptions {
  readonly clock?: MonotonicClock;
  readonly pullRule?: BucketRule;
  readonly maxKeys?: number;
}

/**
 * In-memory rate limit of the synchronisation (`TokenBuckets`, D35, D54), keyed **per session**
 * (an HMAC of its id): a carrier-grade NAT shares an IP between many devices, never a session.
 * Single instance, reset by a restart (`ARCHITECTURE.md` §11). Never logs a key.
 */
export class SyncThrottle {
  private readonly buckets: TokenBuckets;
  private readonly pullRule: BucketRule;

  constructor({
    clock,
    pullRule = SYNC_PULL_RULE,
    maxKeys = SYNC_THROTTLE_MAX_KEYS,
  }: SyncThrottleOptions = {}) {
    this.buckets = new TokenBuckets({ clock, maxKeys });
    this.pullRule = pullRule;
  }

  /** @throws {TooManyAttemptsError} (`429` with `Retry-After`) once the session's bucket is empty. */
  assertPullAllowed(sessionId: string): void {
    const decision = this.buckets.consume([
      { key: `pull:${this.buckets.digest(sessionId)}`, rule: this.pullRule },
    ]);
    if (!decision.allowed) {
      throw new TooManyAttemptsError(decision.retryAfterSeconds);
    }
  }
}
