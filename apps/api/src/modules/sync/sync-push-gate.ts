import { Injectable } from '@nestjs/common';
import type { DiverId } from '../../common/auth/diver-id';
import { TooManyAttemptsError } from '../../common/errors/domain-errors';

/** `Retry-After` of a push refused because another one of the same diver is running. */
export const SYNC_PUSH_BUSY_RETRY_AFTER_SECONDS = 1;

/**
 * One push in flight per diver (D54). The rate limit (`SyncThrottle`) counts batches per session,
 * not their cost: without this gate, a session could send its whole burst in parallel, and several
 * sessions of one diver theirs, each batch up to 25 records in as many transactions. A second push
 * of the same diver while one is running is refused at once (`429`, short `Retry-After`), before
 * its body is read, rather than queued. Released whatever the outcome.
 *
 * In memory, single instance, reset by a restart, like the rate limits (D35, `ARCHITECTURE.md`
 * §11). The set only holds the divers whose push is running: bounded by the requests in flight.
 * Never logs a diver id.
 */
@Injectable()
export class SyncPushGate {
  private readonly running = new Set<string>();

  /**
   * Runs `work` as the only push of `diverId`; `work` is called inside the gate, so that a
   * synchronous throw releases it too.
   *
   * @throws {TooManyAttemptsError} (`429` with `Retry-After`) while another push of the diver runs.
   */
  async run<T>(diverId: DiverId, work: () => Promise<T>): Promise<T> {
    if (this.running.has(diverId)) {
      throw new TooManyAttemptsError(SYNC_PUSH_BUSY_RETRY_AFTER_SECONDS);
    }
    this.running.add(diverId);
    try {
      return await work();
    } finally {
      this.running.delete(diverId);
    }
  }

  /** Number of divers whose push is running (tests, monitoring). */
  get size(): number {
    return this.running.size;
  }
}
