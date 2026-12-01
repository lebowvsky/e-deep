import { inspect } from 'node:util';
import { TokenBuckets } from './token-buckets';

const SLOW = { capacity: 2, refillIntervalMs: 60_000 };
const FAST = { capacity: 5, refillIntervalMs: 1_000 };

describe('TokenBuckets', () => {
  let nowMs: number;
  let buckets: TokenBuckets;

  beforeEach(() => {
    nowMs = 0;
    buckets = new TokenBuckets({ maxKeys: 100, clock: { nowMs: () => nowMs } });
  });

  it('lets an attempt through only when every bucket has a token, and draws from each', () => {
    const attempt = () =>
      buckets.consume([
        { key: 'slow', rule: SLOW },
        { key: 'fast', rule: FAST },
      ]);

    expect(attempt()).toEqual({ allowed: true });
    expect(attempt()).toEqual({ allowed: true });
    expect(attempt()).toEqual({ allowed: false, retryAfterSeconds: 60, justThrottled: true });
    expect(attempt()).toMatchObject({ allowed: false, justThrottled: false });
    // The fast bucket was not drawn from by the refused attempts.
    expect(buckets.consume([{ key: 'fast', rule: FAST }])).toEqual({ allowed: true });
  });

  it('forgets a bucket once full again, and caps the number of buckets', () => {
    const capped = new TokenBuckets({ maxKeys: 2, clock: { nowMs: () => nowMs } });
    for (const key of ['a', 'b', 'c']) {
      capped.consume([{ key, rule: SLOW }]);
    }
    expect(capped.size).toBe(2);

    nowMs += SLOW.refillIntervalMs;
    capped.consume([{ key: 'd', rule: SLOW }]);
    expect(capped.size).toBe(1);
  });

  it('digests a value without keeping it in clear', () => {
    const digest = buckets.digest('marine@example.test');
    buckets.consume([{ key: `email:${digest}`, rule: SLOW }]);

    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).toBe(buckets.digest('marine@example.test'));
    expect(inspect(buckets, { depth: 5 })).not.toContain('marine@example.test');
  });
});
