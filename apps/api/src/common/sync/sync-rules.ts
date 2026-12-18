import { FullSyncRequiredError } from '../errors/domain-errors';
import {
  compareSyncInstants,
  MICROSECONDS_PER_MILLISECOND,
  syncInstantMicros,
  type SyncInstant,
} from './sync-instant';
import type { SyncedWrite } from './sync.types';

const MS_PER_DAY = 86_400_000;

/** Start of the purge horizon: tombstones deleted before this instant may be purged. */
export function purgeHorizonStart(now: Date, horizonDays: number): Date {
  return new Date(now.getTime() - horizonDays * MS_PER_DAY);
}

/**
 * D-12 d: a client whose last successful pull predates the purge horizon may push records that were
 * purged meanwhile (an upsert of an unknown id is a creation): it must fully resync first.
 *
 * @throws {FullSyncRequiredError}
 */
export function assertWithinPurgeHorizon(lastPulledAt: Date, now: Date, horizonDays: number): void {
  if (lastPulledAt.getTime() < purgeHorizonStart(now, horizonDays).getTime()) {
    throw new FullSyncRequiredError();
  }
}

/**
 * D-12 d at the microsecond, for the instants of the protocol (`SyncInstant`): the `issuedAt` of a
 * pull cursor, the `lastPulledAt` of a push. The horizon is the one of the purge
 * (`purgeHorizonStart`, at the millisecond of `serverTime`); an instant on it is still within.
 *
 * @throws {FullSyncRequiredError} when `instant` is earlier than the horizon.
 */
export function assertInstantWithinPurgeHorizon(
  instant: SyncInstant,
  serverTime: SyncInstant,
  horizonDays: number,
): void {
  const now = new Date(Number(syncInstantMicros(serverTime) / MICROSECONDS_PER_MILLISECOND));
  const horizonMicros =
    BigInt(purgeHorizonStart(now, horizonDays).getTime()) * MICROSECONDS_PER_MILLISECOND;
  if (syncInstantMicros(instant) < horizonMicros) {
    throw new FullSyncRequiredError();
  }
}

/** Server state needed by the deletion guard. */
export interface TombstoneState {
  /** The row's `updated_at` at the microsecond (`readUpdatedAtIn`), not the entity's `Date`. */
  readonly updatedAt: SyncInstant;
  readonly deletedAt: Date | null;
}

/**
 * D-12 a: a late device must not undo a deletion it has not seen. The write is stale when the server
 * row is a tombstone more recent than the client's `baseUpdatedAt` and the client sends it alive.
 * A restoration made with an up-to-date `baseUpdatedAt` is accepted.
 *
 * Compared at the microsecond, the precision of the pull cursor the client reads its base from
 * (D-41): a tombstone written within the same millisecond as the base is still seen as newer.
 */
export function isStaleRestore(server: TombstoneState, write: SyncedWrite): boolean {
  if (server.deletedAt === null || write.deleted) {
    return false;
  }
  return (
    write.baseUpdatedAt === null || compareSyncInstants(server.updatedAt, write.baseUpdatedAt) > 0
  );
}

/**
 * D-42: the `deleted_at` an upsert writes, decided by the server whatever the client sent. A row
 * the write deletes (live or absent) gets `now`; a row already deleted keeps its own instant (no
 * key: the upsert leaves the column as it is); a live write clears it.
 *
 * @param existing the row as locked by the transaction, `null` when it does not exist yet.
 */
export function tombstoneToWrite(
  existing: { readonly deletedAt: Date | null } | null,
  deleted: boolean,
  now: Date,
): { readonly deletedAt?: Date | null } {
  if (!deleted) {
    return { deletedAt: null };
  }
  return existing !== null && existing.deletedAt !== null ? {} : { deletedAt: now };
}
