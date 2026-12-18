import { TooManyAttemptsError } from '../../common/errors/domain-errors';
import { SYNC_PULL_RULE, SyncThrottle } from './sync-throttle';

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
