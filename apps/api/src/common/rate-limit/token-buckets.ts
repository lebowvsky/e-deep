import { createHmac, randomBytes } from 'node:crypto';
import { monotonicClock, type MonotonicClock } from '../time/clock';

/** A token bucket: `capacity` attempts in a burst, one more every `refillIntervalMs`. */
export interface BucketRule {
  readonly capacity: number;
  readonly refillIntervalMs: number;
}

/** A bucket to draw from: its key (never personal data in clear, see `digest`) and its rule. */
export interface BucketRequest {
  readonly key: string;
  readonly rule: BucketRule;
}

export type ThrottleDecision =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly retryAfterSeconds: number;
      /** `true` on the first refusal since a key ran dry: trace a refusal once per window. */
      readonly justThrottled: boolean;
    };

export interface TokenBucketsOptions {
  readonly clock?: MonotonicClock | undefined;
  /** Most buckets kept in memory; beyond it, the least recently updated one is evicted. */
  readonly maxKeys: number;
}

/** Buckets inspected per attempt to forget the full ones: bounded work, no timer. */
const SWEEP_BATCH = 32;

/** Stored state of a bucket that is not full; a full bucket has no entry. */
interface BucketState {
  readonly rule: BucketRule;
  readonly tokens: number;
  readonly updatedAtMs: number;
  /** A refusal was already reported since the bucket ran dry. */
  readonly throttleReported: boolean;
}

interface BucketView {
  readonly key: string;
  readonly rule: BucketRule;
  readonly tokens: number;
  readonly stored: BucketState | undefined;
}

/**
 * In-memory token buckets (D35), shared by the rate limits of the API: an attempt draws from one
 * or several buckets and goes through only when each has a token, then consumes one from each.
 *
 * Only drained buckets are stored, and only by an allowed attempt: a refused one never adds an
 * entry. A bucket is forgotten once full again (incremental sweep), and the map is capped (LRU
 * eviction) rather than refusing every attempt: failing closed would let anyone lock everybody
 * out. Time is monotonic. Single instance only, reset by a restart: accepted debt (D35,
 * `ARCHITECTURE.md` §11). Keys built from personal data go through `digest` (HMAC with a random
 * key per process: the map cannot be reversed with a dictionary). Never logs a key.
 */
export class TokenBuckets {
  /** Insertion order = least recently updated first (an update re-inserts). */
  private readonly buckets = new Map<string, BucketState>();
  private readonly hmacKey = randomBytes(32);
  private readonly clock: MonotonicClock;
  private readonly maxKeys: number;

  constructor({ clock = monotonicClock, maxKeys }: TokenBucketsOptions) {
    this.clock = clock;
    this.maxKeys = maxKeys;
  }

  consume(requests: readonly BucketRequest[]): ThrottleDecision {
    const nowMs = this.clock.nowMs();
    this.sweep(nowMs);
    const views = requests.map(({ key, rule }) => this.view(key, rule, nowMs));
    const empty = views.filter((view) => view.tokens < 1);
    if (empty.length > 0) {
      return this.refuse(empty, nowMs);
    }
    for (const view of views) {
      this.store(view.key, {
        rule: view.rule,
        tokens: view.tokens - 1,
        updatedAtMs: nowMs,
        throttleReported: false,
      });
    }
    return { allowed: true };
  }

  /** HMAC-SHA256 of `value` under the process key, in hex: a bucket key that reveals nothing. */
  digest(value: string): string {
    return createHmac('sha256', this.hmacKey).update(value, 'utf8').digest('hex');
  }

  /** Number of buckets kept in memory (tests, monitoring). */
  get size(): number {
    return this.buckets.size;
  }

  /** Only existing (drained) buckets are touched: a refusal never grows the map. */
  private refuse(empty: readonly BucketView[], nowMs: number): ThrottleDecision {
    let justThrottled = false;
    for (const { key, rule, tokens, stored } of empty) {
      if (stored !== undefined && !stored.throttleReported) {
        justThrottled = true;
        this.store(key, { rule, tokens, updatedAtMs: nowMs, throttleReported: true });
      }
    }
    const waitMs = Math.max(...empty.map((view) => (1 - view.tokens) * view.rule.refillIntervalMs));
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
      justThrottled,
    };
  }

  /** The bucket of `key` refilled up to now, without storing anything (absent = full). */
  private view(key: string, rule: BucketRule, nowMs: number): BucketView {
    const stored = this.buckets.get(key);
    return {
      key,
      rule,
      stored,
      tokens: stored === undefined ? rule.capacity : refilled(stored, rule, nowMs),
    };
  }

  private store(key: string, state: BucketState): void {
    this.buckets.delete(key);
    this.buckets.set(key, state);
    while (this.buckets.size > this.maxKeys) {
      const oldest = this.buckets.keys().next();
      if (oldest.done === true) {
        break;
      }
      this.buckets.delete(oldest.value);
    }
  }

  /** Forgets the full buckets among the least recently updated ones; bounded per call. */
  private sweep(nowMs: number): void {
    let inspected = 0;
    for (const [key, state] of this.buckets) {
      if (inspected === SWEEP_BATCH) {
        return;
      }
      inspected += 1;
      if (refilled(state, state.rule, nowMs) >= state.rule.capacity) {
        this.buckets.delete(key);
      }
    }
  }
}

function refilled(state: BucketState, rule: BucketRule, nowMs: number): number {
  const elapsedMs = Math.max(0, nowMs - state.updatedAtMs);
  return Math.min(rule.capacity, state.tokens + elapsedMs / rule.refillIntervalMs);
}
