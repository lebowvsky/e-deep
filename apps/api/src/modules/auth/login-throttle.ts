import {
  TokenBuckets,
  type BucketRule,
  type ThrottleDecision,
} from '../../common/rate-limit/token-buckets';
import type { MonotonicClock } from '../../common/time/clock';

export type { BucketRule, ThrottleDecision } from '../../common/rate-limit/token-buckets';

/** One rule per key kind: the IP of a browser, the IP of a native app, the email. */
export type ThrottleRules = Readonly<Record<'ip' | 'nativeIp' | 'email', BucketRule>>;

/**
 * Capacities (D35, D53). Per IP: a burst of 30, then one every 20 s (180 an hour), loose enough for
 * a club behind one NAT. Per IP of a native client (the mobile login): a burst of 60, same refill,
 * because mobile operators put many subscribers behind one address (CGNAT). Per email: a burst of
 * 5, then one every 2 minutes (30 an hour), which keeps an online guess of a single account
 * negligible against a 15-character password; the same bucket whatever the client.
 */
export const LOGIN_THROTTLE_RULES = {
  ip: { capacity: 30, refillIntervalMs: 20_000 },
  nativeIp: { capacity: 60, refillIntervalMs: 20_000 },
  email: { capacity: 5, refillIntervalMs: 120_000 },
} as const satisfies ThrottleRules;

/**
 * Most buckets kept in memory (a few MB). Beyond it, the least recently used bucket is evicted
 * rather than refusing every attempt: failing closed would let anyone with enough IPs lock every
 * diver out. Eviction only gives a fresh bucket back to a key idle for longest, and filling the
 * map requires attempts that are themselves limited per IP.
 */
export const LOGIN_THROTTLE_MAX_KEYS = 100_000;

/** Who attempts: a browser (web, admin, sign-up) or the native app (mobile login, D53). */
export type ThrottleClient = 'browser' | 'native';

export interface ThrottleAttempt {
  readonly ip: string;
  /** Normalised email (`normalizeEmail`); keyed by an HMAC, never kept in clear. */
  readonly email: string;
  /** `browser` when absent. Picks the IP bucket; the email bucket is shared by both. */
  readonly client?: ThrottleClient;
}

export interface LoginThrottleOptions {
  readonly clock?: MonotonicClock;
  readonly rules?: ThrottleRules;
  readonly maxKeys?: number;
}

/**
 * In-memory rate limit of the password attempts (D35): two independent token buckets
 * (`TokenBuckets`), keyed by IP and `email:<HMAC-SHA256 of the normalised email>`, counted
 * whether the account exists or not (a `429` reveals nothing). An attempt goes through only when
 * both buckets have a token, and then consumes one from each. The IP bucket of a native client is
 * a separate, larger one (`native-ip:<ip>`, D53): app logins from a mobile operator's shared
 * address neither drain nor get the browsers' allowance of that address. The email bucket is the
 * same for both, so a native client gains no extra guesses on an account. Capped at
 * `LOGIN_THROTTLE_MAX_KEYS` buckets. Single instance only, reset by a restart: accepted debt
 * (docs/plans/auth.md §8). Never logs a key.
 */
export class LoginThrottle {
  private readonly buckets: TokenBuckets;
  private readonly rules: ThrottleRules;

  constructor({
    clock,
    rules = LOGIN_THROTTLE_RULES,
    maxKeys = LOGIN_THROTTLE_MAX_KEYS,
  }: LoginThrottleOptions = {}) {
    this.buckets = new TokenBuckets({ clock, maxKeys });
    this.rules = rules;
  }

  consume({ ip, email, client = 'browser' }: ThrottleAttempt): ThrottleDecision {
    const ipBucket =
      client === 'native'
        ? { key: `native-ip:${ip}`, rule: this.rules.nativeIp }
        : { key: `ip:${ip}`, rule: this.rules.ip };
    return this.buckets.consume([
      ipBucket,
      { key: `email:${this.buckets.digest(email)}`, rule: this.rules.email },
    ]);
  }

  /** Number of buckets kept in memory (tests, monitoring). */
  get size(): number {
    return this.buckets.size;
  }
}
