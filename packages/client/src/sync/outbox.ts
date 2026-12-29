// The outbox (§2.4): the local writes not yet accepted by the server, one entry per record, and
// the batches of the push (D-39: 1 to 25 changes, a body of at most 100 kB).
import type {
  SiteCreateRequest,
  SyncChange,
  SyncDiveWrite,
  SyncInstant,
  SyncProtocolVersion,
  SyncPushRequest,
} from '@e-deep/shared';
import type { LocalStoreTransaction, OutboxEntry } from './localStore';
import { captureServerCopy, restoreServerCopy } from './serverCopy';
import { syncIdKey } from './syncIds';
import { NEVER_SERVED } from './syncInstants';

/**
 * The key of the outbox entry of `change`: the site's id, or the event's for a dive, in lower case
 * (`syncIdKey`).
 */
export function outboxIdOf(change: SyncChange): string {
  switch (change.kind) {
    case 'site':
      return syncIdKey(change.record.id);
    case 'dive':
      return syncIdKey(change.record.event.id);
    case 'dive-delete':
      return syncIdKey(change.id);
  }
}

/** The `baseUpdatedAt` the change is sent with. */
export function baseUpdatedAtOf(change: SyncChange): SyncInstant | null {
  return change.kind === 'dive-delete' ? change.baseUpdatedAt : change.record.baseUpdatedAt;
}

/** `change` built on `baseUpdatedAt` instead (`LocalStoreTransaction.updateOutboxBase`). */
export function withBaseUpdatedAt(change: SyncChange, baseUpdatedAt: SyncInstant): SyncChange {
  switch (change.kind) {
    case 'site':
      return { kind: 'site', record: { ...change.record, baseUpdatedAt } };
    case 'dive':
      return { kind: 'dive', record: { ...change.record, baseUpdatedAt } };
    case 'dive-delete':
      return { ...change, baseUpdatedAt };
  }
}

/**
 * Queues the change `changeOn` builds, in the transaction of the local write it records, and
 * returns its `seq`. The first unpushed write of a record is built on the `baseUpdatedAt` given
 * (the record's `updatedAt` as last pulled, `null` for a creation) and takes its server copy from
 * the record's local rows; a later one keeps the base, the server copy and `sent` of the entry it
 * replaces, a creation's `null` base included, since the server has seen none of the versions in
 * between (D-41).
 */
async function queue(
  tx: LocalStoreTransaction,
  kind: 'site' | 'dive',
  id: string,
  baseUpdatedAt: SyncInstant | null,
  changeOn: (base: SyncInstant | null) => SyncChange,
): Promise<number> {
  const key = syncIdKey(id);
  const previous = await tx.readOutbox(key);
  if (previous !== null) {
    return tx.putOutbox({
      id: key,
      change: changeOn(isDeletionProbe(previous) ? null : baseUpdatedAtOf(previous.change)),
      serverCopy: previous.serverCopy,
      sent: previous.sent,
      deleteAfterCreation: false,
    });
  }
  return tx.putOutbox({
    id: key,
    change: changeOn(baseUpdatedAt),
    serverCopy: baseUpdatedAt === null ? null : await captureServerCopy(tx, kind, key),
    sent: false,
    deleteAfterCreation: false,
  });
}

// The `record*` functions run in the transaction of the local write they record, BEFORE it writes
// the local rows: the first write of a record takes its server copy from them.

/** Records the local creation or edit of a site (`baseUpdatedAt`: `null` for a creation). */
export function recordSiteWrite(
  tx: LocalStoreTransaction,
  site: SiteCreateRequest,
  baseUpdatedAt: SyncInstant | null,
): Promise<number> {
  return queue(tx, 'site', site.id, baseUpdatedAt, (base) => ({
    kind: 'site',
    record: { ...site, baseUpdatedAt: base },
  }));
}

/** Records the local creation or edit of a whole dive (`baseUpdatedAt`: `null` for a creation). */
export function recordDiveWrite(
  tx: LocalStoreTransaction,
  dive: Omit<SyncDiveWrite, 'baseUpdatedAt'>,
  baseUpdatedAt: SyncInstant | null,
): Promise<number> {
  return queue(tx, 'dive', dive.event.id, baseUpdatedAt, (base) => ({
    kind: 'dive',
    record: { ...dive, baseUpdatedAt: base },
  }));
}

/** Deletes a dive the server may hold, though it never gave the device a base for it. */
export const deletionProbe = (id: string): SyncChange => ({
  kind: 'dive-delete',
  id,
  baseUpdatedAt: NEVER_SERVED,
});

export const isDeletionProbe = ({ change }: Pick<OutboxEntry, 'change'>): boolean =>
  change.kind === 'dive-delete' && change.baseUpdatedAt === NEVER_SERVED;

/**
 * Records the local deletion of the dive of `eventId` and returns the `seq` of its entry, `null`
 * when nothing is left to send.
 * - A dive the server has accepted (a base, the entry's or the one given): a `dive-delete` on it.
 * - A creation never sent: nothing to delete there, its entry is dropped.
 * - A creation refused (blocked): an earlier version of it may have reached the server, its answer
 *   lost. A `dive-delete` on `NEVER_SERVED` settles it: the server has no such dive, or answers
 *   with the one it holds, which is then deleted (see `applyPushResults`).
 * - A creation sent but not settled (it may have reached the server, its answer not back yet or
 *   lost): the entry keeps the creation, marked `deleteAfterCreation`. The push sends the creation
 *   again, and its result settles the deletion (see `applyPushResults`).
 */
export async function recordDiveDelete(
  tx: LocalStoreTransaction,
  eventId: string,
  baseUpdatedAt: SyncInstant | null,
): Promise<number | null> {
  const id = syncIdKey(eventId);
  const previous = await tx.readOutbox(id);
  if (previous === null) {
    if (baseUpdatedAt === null) return null;
    return tx.putOutbox({
      id,
      change: { kind: 'dive-delete', id, baseUpdatedAt },
      serverCopy: await captureServerCopy(tx, 'dive', id),
      sent: false,
      deleteAfterCreation: false,
    });
  }
  const base = baseUpdatedAtOf(previous.change);
  const kept = { id, serverCopy: previous.serverCopy, sent: previous.sent };
  if (base !== null) {
    return tx.putOutbox({
      ...kept,
      change: { kind: 'dive-delete', id, baseUpdatedAt: base },
      deleteAfterCreation: false,
    });
  }
  if (previous.deleteAfterCreation) return previous.seq;
  if (!previous.sent) {
    await tx.removeOutbox(id, previous.seq);
    return null;
  }
  if (previous.blocked !== null) {
    return tx.putOutbox({ ...kept, change: deletionProbe(id), deleteAfterCreation: false });
  }
  return tx.putOutbox({ ...kept, change: previous.change, deleteAfterCreation: true });
}

/**
 * The diver gives up the local version of `id` (a blocked entry, typically): the entry goes and
 * its server copy is put back over the local rows (`restoreServerCopy`): a creation never served
 * loses its rows; a copy the client cannot rebuild resets the retained state instead, for a full
 * resync at the next cycle. Tells whether there was an entry.
 */
export async function abandonLocalWrite(tx: LocalStoreTransaction, id: string): Promise<boolean> {
  const entry = await tx.readOutbox(syncIdKey(id));
  if (entry === null || !(await tx.removeOutbox(entry.id, entry.seq))) return false;
  await restoreServerCopy(tx, entry);
  return true;
}

/** Changes per push (D-39). */
export const MAX_CHANGES_PER_PUSH = 25;

/** Bytes of a push body, under the server's 100 kB (`JSON_BODY_LIMIT`) to keep a margin. */
export const MAX_PUSH_BODY_BYTES = 90_000;

/**
 * Length in UTF-8 of `text`, as `JSON.stringify` writes it (well-formed: no lone surrogate). By
 * hand, `TextEncoder` being a global of the runtime (D48). A lone surrogate counts 3 bytes here,
 * while `JSON.stringify` escapes it to 6 (`\udxxx`): the margin of `MAX_PUSH_BODY_BYTES` under
 * the server's limit covers the gap.
 */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff && index + 1 < text.length) {
      // A surrogate pair: one code point beyond the BMP, four bytes.
      bytes += 4;
      index += 1;
    } else bytes += 3;
  }
  return bytes;
}

/** The next batch of the outbox, and the entries too large to ever be sent. */
export interface OutboxBatch {
  /** In the order of `changes`. */
  entries: OutboxEntry[];
  request: SyncPushRequest;
  /** Entries whose change alone exceeds `MAX_PUSH_BODY_BYTES`. */
  tooLarge: OutboxEntry[];
}

export interface NextBatchOptions {
  protocolVersion: SyncProtocolVersion;
  lastPulledAt: SyncInstant;
  /** `${id}:${seq}` of the entries already sent by this cycle: each version is sent once. */
  sent?: ReadonlySet<string>;
}

/** The key of an entry's version in `NextBatchOptions.sent`. */
export const sentKeyOf = ({ id, seq }: Pick<OutboxEntry, 'id' | 'seq'>): string => `${id}:${seq}`;

const kindRank = (entry: OutboxEntry): number => (entry.change.kind === 'site' ? 0 : 1);

/**
 * The next push of `entries` (as `listOutbox` returns them): the unblocked ones not yet sent, the
 * sites first (a dive may use a site created offline), in the order of the local writes otherwise;
 * at most `MAX_CHANGES_PER_PUSH`, and a body of at most `MAX_PUSH_BODY_BYTES`. `null` when nothing
 * is left to send.
 */
export function nextBatch(
  entries: readonly OutboxEntry[],
  { protocolVersion, lastPulledAt, sent = new Set() }: NextBatchOptions,
): OutboxBatch | null {
  const pending = entries
    .filter((entry) => entry.blocked === null && !sent.has(sentKeyOf(entry)))
    .sort((left, right) => kindRank(left) - kindRank(right) || left.seq - right.seq);

  const envelope: SyncPushRequest = { protocolVersion, lastPulledAt, changes: [] };
  // The empty envelope, then each change and its separating comma.
  const envelopeBytes = utf8Length(JSON.stringify(envelope));
  let bytes = envelopeBytes;
  const batch: OutboxEntry[] = [];
  const tooLarge: OutboxEntry[] = [];

  for (const entry of pending) {
    if (batch.length === MAX_CHANGES_PER_PUSH) break;
    const changeBytes = utf8Length(JSON.stringify(entry.change));
    if (envelopeBytes + changeBytes > MAX_PUSH_BODY_BYTES) {
      tooLarge.push(entry);
      continue;
    }
    const size = changeBytes + (batch.length === 0 ? 0 : 1);
    if (bytes + size > MAX_PUSH_BODY_BYTES) break;
    batch.push(entry);
    bytes += size;
  }

  if (batch.length === 0 && tooLarge.length === 0) return null;
  return {
    entries: batch,
    request: { ...envelope, changes: batch.map(({ change }) => change) },
    tooLarge,
  };
}
