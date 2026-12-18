import { TooManyAttemptsError } from '../../common/errors/domain-errors';
import { SYNC_PULL_RULE, SYNC_PUSH_RULE, SyncThrottle } from './sync-throttle';

const SESSION_A = '01900000-0000-7000-8000-0000000000e1';
const SESSION_B = '01900000-0000-7000-8000-0000000000e2';

describe('SyncThrottle', () => {
  let nowMs: number;
  let throttle: SyncThrottle;

  beforeEach(() => {
    nowMs = 0;
    throttle = new SyncThrottle({ clock: { nowMs: () => nowMs } });
  });

  /** The error of a refused pull (fails the test when the pull is allowed). */
  function refusalOf(sessionId: string): TooManyAttemptsError {
    try {
      throttle.assertPullAllowed(sessionId);
    } catch (error) {
      if (error instanceof TooManyAttemptsError) {
        return error;
      }
      throw error;
    }
    throw new Error('Expected a 429');
  }

  function drain(sessionId: string): void {
    for (let page = 0; page < 60; page += 1) {
      throttle.assertPullAllowed(sessionId);
    }
  }

  it('is a burst of 60 pages, then one per second', () => {
    expect(SYNC_PULL_RULE).toStrictEqual({ capacity: 60, refillIntervalMs: 1_000 });
  });

  it('allows 60 pulls in a burst, then refuses with a retry delay', () => {
    expect(() => drain(SESSION_A)).not.toThrow();

    const refused = refusalOf(SESSION_A);

    expect(refused.code).toBe('too-many-attempts');
    expect(refused.retryAfterSeconds).toBe(1);
  });

  it('refills one pull per second (fake clock)', () => {
    drain(SESSION_A);
    refusalOf(SESSION_A);

    nowMs += 999;
    refusalOf(SESSION_A);

    nowMs += 1;
    expect(() => throttle.assertPullAllowed(SESSION_A)).not.toThrow();
    refusalOf(SESSION_A);
  });

  it('keeps the sessions independent', () => {
    drain(SESSION_A);
    refusalOf(SESSION_A);

    expect(() => drain(SESSION_B)).not.toThrow();
    refusalOf(SESSION_B);
  });
});

describe('SyncThrottle, push', () => {
  let nowMs: number;
  let throttle: SyncThrottle;

  beforeEach(() => {
    nowMs = 0;
    throttle = new SyncThrottle({ clock: { nowMs: () => nowMs } });
  });

  function refusalOf(run: () => void): TooManyAttemptsError {
    try {
      run();
    } catch (error) {
      if (error instanceof TooManyAttemptsError) {
        return error;
      }
      throw error;
    }
    throw new Error('Expected a 429');
  }

  function drainPushes(sessionId: string): void {
    for (let batch = 0; batch < 10; batch += 1) {
      throttle.assertPushAllowed(sessionId);
    }
  }

  it('is a burst of 10 batches, then one every 6 seconds', () => {
    expect(SYNC_PUSH_RULE).toStrictEqual({ capacity: 10, refillIntervalMs: 6_000 });
  });

  it('allows 10 pushes in a burst, then refuses with a retry delay of 6 s', () => {
    expect(() => drainPushes(SESSION_A)).not.toThrow();

    const refused = refusalOf(() => throttle.assertPushAllowed(SESSION_A));

    expect(refused.code).toBe('too-many-attempts');
    expect(refused.retryAfterSeconds).toBe(6);
  });

  it('refills one push every 6 seconds (fake clock)', () => {
    drainPushes(SESSION_A);

    nowMs += 5_999;
    refusalOf(() => throttle.assertPushAllowed(SESSION_A));

    nowMs += 1;
    expect(() => throttle.assertPushAllowed(SESSION_A)).not.toThrow();
    refusalOf(() => throttle.assertPushAllowed(SESSION_A));
  });

  it('keeps the sessions independent', () => {
    drainPushes(SESSION_A);

    expect(() => drainPushes(SESSION_B)).not.toThrow();
    refusalOf(() => throttle.assertPushAllowed(SESSION_B));
  });

  it('keeps the push and the pull buckets of a session independent', () => {
    drainPushes(SESSION_A);
    refusalOf(() => throttle.assertPushAllowed(SESSION_A));

    for (let page = 0; page < 60; page += 1) {
      throttle.assertPullAllowed(SESSION_A);
    }
    refusalOf(() => throttle.assertPullAllowed(SESSION_A));

    nowMs += 6_000;
    expect(() => throttle.assertPushAllowed(SESSION_A)).not.toThrow();
  });
});
