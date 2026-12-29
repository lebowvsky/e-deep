// The server's version of a record held by the outbox (§2.4, lot 3c): taken from the local rows at
// the first local write, refreshed by the pull, restored when the diver abandons the local version.
import type {
  SyncEventRecord,
  SyncParticipationRecord,
  SyncRecord,
  SyncTombstone,
} from '@e-deep/shared';
import { INITIAL_SYNC_STATE } from './cursor';
import type {
  DiveServerCopy,
  LocalStoreTransaction,
  OutboxEntry,
  OutboxServerCopy,
} from './localStore';
import { mergeSiteIn } from './siteMerges';
import { sameSyncId } from './syncIds';

/** A server version the client cannot rebuild as a pull record (`OutboxServerCopy`). */
export const UNKNOWN_SERVER_COPY: OutboxServerCopy = { kind: 'unknown' };

/**
 * The server copy of the record `id` taken from its local rows, as the last pull (or push) left
 * them: to be read before the local write changes them. `unknown` when a row is missing.
 */
export async function captureServerCopy(
  tx: LocalStoreTransaction,
  kind: 'site' | 'dive',
  id: string,
): Promise<OutboxServerCopy> {
  if (kind === 'site') {
    const row = await tx.read('sites', id);
    return row === null ? UNKNOWN_SERVER_COPY : { kind: 'site', row };
  }
  const event = await tx.read('events', id);
  const participation = await tx.readParticipationOf(id);
  return event === null || participation === null
    ? UNKNOWN_SERVER_COPY
    : { kind: 'dive', event, participation };
}

const diveCopyOf = (copy: OutboxServerCopy): DiveServerCopy =>
  copy?.kind === 'dive' ? copy : { kind: 'dive', event: null, participation: null };

/** `copy` with the event the pull served. */
export const withServedEvent = (
  copy: OutboxServerCopy,
  event: SyncEventRecord | SyncTombstone,
): DiveServerCopy => ({ ...diveCopyOf(copy), event });

/** `copy` with the participation the pull served. */
export const withServedParticipation = (
  copy: OutboxServerCopy,
  participation: SyncParticipationRecord | SyncTombstone,
): DiveServerCopy => ({ ...diveCopyOf(copy), participation });

/**
 * Upserts a live participation the server serves. The local base holds the diver's own
 * participations only, one per event: the participation of a dive created on the device has an id
 * of its own, the server draws another (D-39), so any other local participation of the same event
 * makes way for the server's first. A participation tombstone needs no such care: the server only
 * removes the diver's participation with its event, whose removal cascades locally.
 */
export async function upsertServedParticipation(
  tx: LocalStoreTransaction,
  participation: SyncParticipationRecord,
): Promise<void> {
  const local = await tx.readParticipationOf(participation.eventId);
  if (local !== null && !sameSyncId(local.id, participation.id)) {
    await tx.delete('participations', local.id);
  }
  await tx.upsert('participations', participation);
}

/**
 * Writes the server state of a record into the local base, as a pull would (live rows parents
 * first, tombstones children first, a merged site's local dives moved to its target; the outbox
 * entries are left as they are: the server redirects a dive pushed on a merged site, RG-36).
 */
export async function applyServerRecord(
  tx: LocalStoreTransaction,
  record: SyncRecord,
): Promise<void> {
  if (record.kind === 'site') {
    const { row } = record;
    if (row.deletedAt === null) return tx.upsert('sites', row);
    if (row.mergedIntoId !== null) return mergeSiteIn(tx, row.id, row.mergedIntoId);
    return tx.delete('sites', row.id);
  }
  const { event, participation } = record;
  if (event.deletedAt === null) await tx.upsert('events', event);
  if (participation.deletedAt === null) await upsertServedParticipation(tx, participation);
  else await tx.delete('participations', participation.id);
  if (event.deletedAt !== null) await tx.delete('events', event.id);
}

/** Whether `copy` is enough to put the server's version back, without asking the server for it. */
export function isRestorable(copy: OutboxServerCopy): boolean {
  if (copy === null || copy.kind === 'site') return true;
  if (copy.kind === 'unknown' || copy.event === null) return false;
  return copy.event.deletedAt !== null || copy.participation !== null;
}

/**
 * Restores a complete dive copy over the local rows of `eventId`; `false` when the copy is not
 * complete (a part not served yet), nothing written then.
 */
async function restoreDive(
  tx: LocalStoreTransaction,
  eventId: string,
  { event, participation }: DiveServerCopy,
): Promise<boolean> {
  if (event !== null && event.deletedAt !== null) {
    // The event's removal takes its participation with it (the local cascade).
    await tx.delete('events', eventId);
    return true;
  }
  if (event === null || participation === null) return false;
  // A local participation of another id (a dive created on the device) makes way for the server's
  // (`upsertServedParticipation`).
  await applyServerRecord(tx, { kind: 'dive', event, participation });
  return true;
}

/**
 * Puts back the server version of the record of `entry` (abandoned by the diver) in place of its
 * local rows: a creation never served loses its rows, a known copy is written back (live rows
 * upserted, tombstones applied). A copy `unknown`, or a dive copy not complete, restores nothing:
 * the retained state is reset instead, and the next cycle runs a full resync, which writes the
 * server version over the rows no entry holds any more.
 */
export async function restoreServerCopy(
  tx: LocalStoreTransaction,
  { id, change, serverCopy }: OutboxEntry,
): Promise<void> {
  if (serverCopy === null) {
    return tx.delete(change.kind === 'site' ? 'sites' : 'events', id);
  }
  if (serverCopy.kind === 'site') return applyServerRecord(tx, serverCopy);
  if (serverCopy.kind === 'dive' && (await restoreDive(tx, id, serverCopy))) return;
  await tx.writeSyncState(INITIAL_SYNC_STATE);
}
