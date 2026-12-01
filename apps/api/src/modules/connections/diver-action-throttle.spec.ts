import { TooManyAttemptsError } from '../../common/errors/domain-errors';
import { DiverActionThrottle } from './diver-action-throttle';

const DIVER = '01900000-0000-7000-8000-00000000000a';
const OTHER = '01900000-0000-7000-8000-00000000000b';
const RULE = { capacity: 3, refillIntervalMs: 30_000 };

describe('DiverActionThrottle', () => {
  let nowMs: number;
  let throttle: DiverActionThrottle;

  beforeEach(() => {
    nowMs = 0;
    throttle = new DiverActionThrottle({ rule: RULE, clock: { nowMs: () => nowMs } });
  });

  function refusal(diverId: string): TooManyAttemptsError {
    try {
      throttle.assertAllowed(diverId);
    } catch (error) {
      expect(error).toBeInstanceOf(TooManyAttemptsError);
      return error as TooManyAttemptsError;
    }
    throw new Error('Expected a refusal');
  }

  it('allows a burst, then refuses with the delay to wait', () => {
    for (let attempt = 0; attempt < RULE.capacity; attempt += 1) {
      throttle.assertAllowed(DIVER);
    }

    expect(refusal(DIVER).retryAfterSeconds).toBe(30);
  });

  it('counts each diver apart, whatever the case of the id', () => {
    for (let attempt = 0; attempt < RULE.capacity; attempt += 1) {
      throttle.assertAllowed(DIVER);
    }

    expect(() => throttle.assertAllowed(OTHER)).not.toThrow();
    expect(refusal(DIVER.toUpperCase())).toBeInstanceOf(TooManyAttemptsError);
  });

  it('gives a token back every refill interval', () => {
    for (let attempt = 0; attempt < RULE.capacity; attempt += 1) {
      throttle.assertAllowed(DIVER);
    }
    nowMs += RULE.refillIntervalMs;

    expect(() => throttle.assertAllowed(DIVER)).not.toThrow();
    expect(refusal(DIVER)).toBeInstanceOf(TooManyAttemptsError);
  });
});
