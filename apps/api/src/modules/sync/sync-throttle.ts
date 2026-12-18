import { TooManyAttemptsError } from '../../common/errors/domain-errors';
import { TokenBuckets, type BucketRule } from '../../common/rate-limit/token-buckets';
import type { MonotonicClock } from '../../common/time/clock';

/** Pull (D54): a burst of 60 pages, then one per second. */
export const SYNC_PULL_RULE: BucketRule = { capacity: 60, refillIntervalMs: 1_000 };

/** Push (D54): a burst of 10 batches, then one every 6 seconds. */
export const SYNC_PUSH_RULE: BucketRule = { capacity: 10, refillIntervalMs: 6_000 };

/** Most buckets kept in memory (one per active mobile session). */
export const SYNC_THROTTLE_MAX_KEYS = 100_000;

export interface SyncThrottleOptions {
  readonly clock?: MonotonicClock;
  readonly pullRule?: BucketRule;
  readonly pushRule?: BucketRule;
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
  private readonly pushRule: BucketRule;

  constructor({
    clock,
    pullRule = SYNC_PULL_RULE,
    pushRule = SYNC_PUSH_RULE,
    maxKeys = SYNC_THROTTLE_MAX_KEYS,
  }: SyncThrottleOptions = {}) {
    this.buckets = new TokenBuckets({ clock, maxKeys });
    this.pullRule = pullRule;
    this.pushRule = pushRule;
  }

  /** @throws {TooManyAttemptsError} (`429` with `Retry-After`) once the session's bucket is empty. */
  assertPullAllowed(sessionId: string): void {
    this.consume('pull', sessionId, this.pullRule);
  }

  /**
   * One push batch (up to 25 changes, D-39); its own bucket, independent of the pull's.
   *
   * @throws {TooManyAttemptsError} (`429` with `Retry-After`) once the session's bucket is empty.
   */
  assertPushAllowed(sessionId: string): void {
    this.consume('push', sessionId, this.pushRule);
  }

  private consume(channel: 'pull' | 'push', sessionId: string, rule: BucketRule): void {
    const decision = this.buckets.consume([
      { key: `${channel}:${this.buckets.digest(sessionId)}`, rule },
    ]);
    if (!decision.allowed) {
      throw new TooManyAttemptsError(decision.retryAfterSeconds);
    }
  }
}
