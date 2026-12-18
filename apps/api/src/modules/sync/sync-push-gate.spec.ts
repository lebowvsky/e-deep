import { asDiverId } from '../../common/auth/diver-id';
import { TooManyAttemptsError } from '../../common/errors/domain-errors';
import { SYNC_PUSH_BUSY_RETRY_AFTER_SECONDS, SyncPushGate } from './sync-push-gate';

const DIVER_A = asDiverId('01900000-0000-7000-8000-0000000000d1');
const DIVER_B = asDiverId('01900000-0000-7000-8000-0000000000d2');

/** A push that runs until `finish` is called. */
function pending<T>(value: T): { readonly work: () => Promise<T>; readonly finish: () => void } {
  let finish: () => void = () => undefined;
  const done = new Promise<T>((resolve) => {
    finish = () => resolve(value);
  });
  return { work: () => done, finish: () => finish() };
}

describe('SyncPushGate', () => {
  let gate: SyncPushGate;

  beforeEach(() => {
    gate = new SyncPushGate();
  });

  it('runs a push and answers its result, then holds nothing', async () => {
    await expect(gate.run(DIVER_A, () => Promise.resolve('results'))).resolves.toBe('results');
    expect(gate.size).toBe(0);
  });

  it('refuses a second push of the same diver while one runs: 429 with a 1 s Retry-After', async () => {
    const first = pending('first');
    const running = gate.run(DIVER_A, first.work);
    const second = jest.fn(() => Promise.resolve('second'));

    const refusal = gate.run(DIVER_A, second);

    await expect(refusal).rejects.toThrow(TooManyAttemptsError);
    await expect(refusal).rejects.toMatchObject({
      retryAfterSeconds: SYNC_PUSH_BUSY_RETRY_AFTER_SECONDS,
    });
    expect(SYNC_PUSH_BUSY_RETRY_AFTER_SECONDS).toBe(1);
    // The refused push never starts.
    expect(second).not.toHaveBeenCalled();

    first.finish();
    await expect(running).resolves.toBe('first');
  });

  it('releases once the push is over: the next one of the diver runs', async () => {
    const first = pending('first');
    const running = gate.run(DIVER_A, first.work);
    first.finish();
    await running;

    await expect(gate.run(DIVER_A, () => Promise.resolve('next'))).resolves.toBe('next');
  });

  it('a refused push does not release the running one', async () => {
    const first = pending('first');
    const running = gate.run(DIVER_A, first.work);

    await expect(gate.run(DIVER_A, () => Promise.resolve('x'))).rejects.toThrow(
      TooManyAttemptsError,
    );
    await expect(gate.run(DIVER_A, () => Promise.resolve('x'))).rejects.toThrow(
      TooManyAttemptsError,
    );

    first.finish();
    await running;
    expect(gate.size).toBe(0);
  });

  it.each<[string, () => Promise<never>]>([
    ['a rejected push (4xx, 409, 500)', () => Promise.reject(new Error('push failed'))],
    [
      'a synchronous throw (the envelope read inside the gate)',
      () => {
        throw new Error('bad envelope');
      },
    ],
  ])('releases after %s', async (_case, work) => {
    await expect(gate.run(DIVER_A, work)).rejects.toThrow(Error);
    expect(gate.size).toBe(0);

    await expect(gate.run(DIVER_A, () => Promise.resolve('next'))).resolves.toBe('next');
  });

  it('does not block another diver', async () => {
    const first = pending('a');
    const running = gate.run(DIVER_A, first.work);

    await expect(gate.run(DIVER_B, () => Promise.resolve('b'))).resolves.toBe('b');

    first.finish();
    await running;
  });

  it('is keyed by diver, not by session: two sessions of a diver share it', async () => {
    // The controller hands the session's diver id: two sessions of A both arrive as A.
    const fromPhone = pending('phone');
    const running = gate.run(DIVER_A, fromPhone.work);

    await expect(
      gate.run(asDiverId('01900000-0000-7000-8000-0000000000d1'), () => Promise.resolve('tablet')),
    ).rejects.toThrow(TooManyAttemptsError);

    fromPhone.finish();
    await running;
  });
});
