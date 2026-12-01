import { TooManyAttemptsError } from '../../common/errors/domain-errors';
import { TokenBuckets, type BucketRule } from '../../common/rate-limit/token-buckets';
import type { MonotonicClock } from '../../common/time/clock';

/**
 * Per diver, shared by the invitation preview, its acceptance and the search by pseudo (D77): a
 * burst of 10, then one every 30 s (120 an hour). Enough for a boat of divers scanning each other's
 * QR codes; far too few to enumerate pseudos or tokens.
 */
export const DIVER_ACTION_RULE: BucketRule = { capacity: 10, refillIntervalMs: 30_000 };

/** Most buckets kept in memory (one per active diver). */
export const DIVER_ACTION_MAX_KEYS = 100_000;

export interface DiverActionThrottleOptions {
  readonly clock?: MonotonicClock;
  readonly rule?: BucketRule;
  readonly maxKeys?: number;
}

/**
 * In-memory rate limit of the routes that look a diver up (`TokenBuckets`, like the sign-in, D35),
 * keyed by an HMAC of the diver id. Single instance, reset by a restart (`ARCHITECTURE.md` §11).
 * Never logs a key.
 */
export class DiverActionThrottle {
  private readonly buckets: TokenBuckets;
  private readonly rule: BucketRule;

  constructor({
    clock,
    rule = DIVER_ACTION_RULE,
    maxKeys = DIVER_ACTION_MAX_KEYS,
  }: DiverActionThrottleOptions = {}) {
    this.buckets = new TokenBuckets({ clock, maxKeys });
    this.rule = rule;
  }

  /** @throws {TooManyAttemptsError} (`429` with `Retry-After`) once the diver's bucket is empty. */
  assertAllowed(diverId: string): void {
    const decision = this.buckets.consume([
      { key: `diver:${this.buckets.digest(diverId.toLowerCase())}`, rule: this.rule },
    ]);
    if (!decision.allowed) {
      throw new TooManyAttemptsError(decision.retryAfterSeconds);
    }
  }
}
