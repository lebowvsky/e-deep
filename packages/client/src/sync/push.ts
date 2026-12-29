// The push of the outbox (D-39, D-41, §2.4): batches sent one after the other, the results of each
// applied to the local base in one transaction.
import type {
  ApiFieldErrors,
  SyncChange,
  SyncInstant,
  SyncPushResponse,
  SyncPushResult,
  SyncRecord,
} from '@e-deep/shared';
import type {
  LocalStore,
  LocalStoreTransaction,
  OutboxEntry,
  OutboxServerCopy,
} from './localStore';
import { deletionProbe, isDeletionProbe, nextBatch, sentKeyOf } from './outbox';
import { applyServerRecord, UNKNOWN_SERVER_COPY } from './serverCopy';
import { SYNC_PROTOCOL_VERSION, type SyncApi } from './syncApi';
import { mergeSiteIn } from './siteMerges';
import { sameSyncId } from './syncIds';
import { latestInstant } from './syncInstants';

/** What a push did, batches settled before a stop included. */
export interface PushSummary {
  /** Batches sent and settled. */
  batches: number;
  /** Changes the server applied. */
  applied: number;
  /** Changes refused for a `conflict` or a `stale-restore`: kept as conflict drafts. */
  conflicts: number;
  /** Site changes refused because the site was merged: dropped, its local dives moved. */
  merged: number;
  /** Entries blocked (`invalid`, `failed`, or too large to send). */
  blocked: number;
}

export const EMPTY_PUSH_SUMMARY: PushSummary = {
  batches: 0,
  applied: 0,
  conflicts: 0,
  merged: 0,
  blocked: 0,
};

export function addPushSummaries(left: PushSummary, right: PushSummary): PushSummary {
  return {
    batches: left.batches + right.batches,
    applied: left.applied + right.applied,
    conflicts: left.conflicts + right.conflicts,
    merged: left.merged + right.merged,
    blocked: left.blocked + right.blocked,
  };
}

/**
 * The `fieldErrors` of the change at `index`, keyed by their path in its record
 * (`changes.1.record.participation.maxDepthM` → `participation.maxDepthM`); a path outside the
 * change (the envelope's) is kept as is.
 */
export function recordFieldErrors(fieldErrors: ApiFieldErrors, index: number): ApiFieldErrors {
  const changePrefix = `changes.${index}.`;
  return Object.fromEntries(
    Object.entries(fieldErrors).map(([path, codes]) => {
      if (!path.startsWith(changePrefix)) return [path, codes];
      const inChange = path.slice(changePrefix.length);
      return [inChange.startsWith('record.') ? inChange.slice('record.'.length) : inChange, codes];
    }),
  );
}

type SettleCounts = Omit<PushSummary, 'batches'>;

/** The site a merged site's dives moved to, when `current` tells it. */
function mergeTargetOf(current: SyncRecord | null): string | null {
  if (current?.kind !== 'site' || current.row.deletedAt === null) return null;
  return current.row.mergedIntoId;
}

/**
 * Whether the `current` of a rejected result is the server state of the record `entry` sent: the
 * same kind, the same id, and for a dive a live participation of that event. A merged site's
 * tombstone names another site in `mergedIntoId`, which is expected.
 */
function currentMatches(entry: OutboxEntry, current: SyncRecord): boolean {
  if (entry.change.kind === 'site') {
    return current.kind === 'site' && sameSyncId(current.row.id, entry.id);
  }
  if (current.kind !== 'dive' || !sameSyncId(current.event.id, entry.id)) return false;
  const { participation } = current;
  return participation.deletedAt !== null || sameSyncId(participation.eventId, entry.id);
}

type Deletion = { change: SyncChange; serverCopy: OutboxServerCopy };

/**
 * What is left to send of the deletion `entry` stands for (a creation marked `deleteAfterCreation`,
 * or a probe) once `result` has answered it; `null` when the server holds nothing to delete.
 */
function remainingDeletion(entry: OutboxEntry, result: SyncPushResult): Deletion | null {
  const deletionOn = (baseUpdatedAt: SyncInstant): SyncChange => ({
    kind: 'dive-delete',
    id: entry.id,
    baseUpdatedAt,
  });
  const isProbe = isDeletionProbe(entry);
  switch (result.status) {
    case 'applied':
      // The server holds the change sent, not a pull record. A probe applied: deleted already.
      return isProbe
        ? null
        : { change: deletionOn(result.updatedAt), serverCopy: UNKNOWN_SERVER_COPY };
    case 'rejected': {
      const { current } = result;
      if (current?.kind !== 'dive' || current.event.deletedAt !== null) return null;
      return {
        change: deletionOn(latestInstant(current.event.updatedAt, current.participation.updatedAt)),
        serverCopy: current,
      };
    }
    case 'invalid':
    case 'failed':
      // This version is not there; one sent earlier may be, its answer lost.
      return isProbe ? null : { change: deletionProbe(entry.id), serverCopy: entry.serverCopy };
  }
}

/**
 * Settles the deletion of a dive the server may not hold (`entry`: a creation marked
 * `deleteAfterCreation`, whichever of its versions `result` answers, or a probe): the entry becomes
 * the next `dive-delete` to send, with a new `seq` (pushed by a later batch of the same push), or
 * goes when the server holds nothing to delete.
 */
async function settleUncertainDeletion(
  tx: LocalStoreTransaction,
  entry: OutboxEntry,
  result: SyncPushResult,
  counts: SettleCounts,
): Promise<void> {
  if (result.status === 'applied') counts.applied += 1;
  const deletion = remainingDeletion(entry, result);
  if (deletion === null) {
    await tx.removeOutbox(entry.id, entry.seq);
    return;
  }
  await tx.putOutbox({
    id: entry.id,
    ...deletion,
    sent: false,
    deleteAfterCreation: false,
  });
}

/** The deletion of a dive the server no longer has (purged): it is done, nothing to block. */
const isGoneAlready = ({ change }: OutboxEntry, result: SyncPushResult): boolean =>
  change.kind === 'dive-delete' && result.status === 'failed' && result.code === 'not-found';

/**
 * A dive the server had purged is there again, created by a later write: what was lost with it is no
 * longer to tell, and must not pass for a conflict with the version just taken.
 */
async function forgetPurgedDraft(tx: LocalStoreTransaction, id: string): Promise<void> {
  const draft = (await tx.listConflictDrafts()).find((known) => sameSyncId(known.id, id));
  if (draft?.reason === 'purged') await tx.removeConflictDraft(id);
}

/** Settles one entry with its result; `index` is its place in the batch. */
async function settle(
  tx: LocalStoreTransaction,
  sent: OutboxEntry,
  result: SyncPushResult,
  index: number,
  counts: SettleCounts,
): Promise<void> {
  // The entry as it is now: rewritten since it was sent, possibly.
  const stored = await tx.readOutbox(sent.id);
  if (stored !== null && (stored.deleteAfterCreation || isDeletionProbe(stored))) {
    return settleUncertainDeletion(tx, stored, result, counts);
  }
  const latest = stored ?? sent;

  switch (result.status) {
    case 'applied': {
      await tx.stampUpdatedAt(
        sent.change.kind === 'site' ? 'sites' : 'events',
        sent.id,
        result.updatedAt,
      );
      const removed = await tx.removeOutbox(sent.id, sent.seq);
      if (!removed) {
        // Rewritten while being pushed: the newer version now builds on the one the server took,
        // which the client cannot rebuild as a pull record.
        await tx.updateOutboxBase(sent.id, result.updatedAt);
        await tx.updateOutboxServerCopy(sent.id, UNKNOWN_SERVER_COPY);
      }
      await forgetPurgedDraft(tx, sent.id);
      counts.applied += 1;
      return;
    }
    case 'rejected': {
      const mergedIntoId = result.reason === 'merged' ? mergeTargetOf(result.current) : null;
      if (mergedIntoId !== null && sent.change.kind === 'site') {
        // The site is gone into another: its local dives follow, its edit is dropped. The outbox
        // entries of its dives keep its id: the server redirects them to the target (RG-36).
        await tx.removeOutbox(latest.id, latest.seq);
        await mergeSiteIn(tx, sent.id, mergedIntoId);
        counts.merged += 1;
        return;
      }
      // The server version wins locally, the local one waits in a draft for the diver's choice.
      // A `merged` that names no target is handled as a conflict.
      await tx.putConflictDraft({
        id: sent.id,
        change: latest.change,
        reason: result.reason === 'stale-restore' ? 'stale-restore' : 'conflict',
        current: result.current,
        writtenAt: latest.writtenAt,
      });
      await tx.removeOutbox(latest.id, latest.seq);
      if (result.current !== null) await applyServerRecord(tx, result.current);
      counts.conflicts += 1;
      return;
    }
    case 'invalid':
    case 'failed': {
      if (isGoneAlready(sent, result)) {
        await tx.removeOutbox(sent.id, sent.seq);
        return;
      }
      const reason =
        result.status === 'invalid'
          ? { kind: 'invalid' as const, fieldErrors: recordFieldErrors(result.fieldErrors, index) }
          : { kind: 'failed' as const, code: result.code };
      // A version rewritten since is a new attempt: it stays pushable.
      if (await tx.markOutboxBlocked(sent.id, sent.seq, reason)) counts.blocked += 1;
      return;
    }
  }
}

/**
 * Applies the answer of one push to the local base, in one transaction (§2.4): `applied` removes
 * the entry (or rebases a version rewritten since), `conflict` and `stale-restore` apply the
 * server's `current` and keep the local version as a conflict draft, `merged` moves the site's
 * local dives to its target, `invalid` and `failed` block the entry until the diver edits or
 * abandons it. The creation of a dive deleted while on its way settles its deletion instead, and a
 * deletion the server answers `not-found` is done.
 *
 * @throws Error when the answer does not have one result per change, in their order, or when the
 * `current` of a rejected result is not the server state of the record sent: nothing of the batch
 * is applied then.
 */
export function applyPushResults(
  store: LocalStore,
  sent: readonly OutboxEntry[],
  response: SyncPushResponse,
): Promise<SettleCounts> {
  const { results } = response;
  if (results.length !== sent.length) {
    return Promise.reject(
      new Error(`The push answered ${results.length} results for ${sent.length} changes.`),
    );
  }
  const pairs = sent.map((entry, index) => ({ entry, result: results[index] as SyncPushResult }));
  if (pairs.some(({ entry, result }) => result.id !== null && !sameSyncId(result.id, entry.id))) {
    return Promise.reject(new Error('The push answered results out of the order of its changes.'));
  }
  if (
    pairs.some(
      ({ entry, result }) =>
        result.status === 'rejected' &&
        result.current !== null &&
        !currentMatches(entry, result.current),
    )
  ) {
    return Promise.reject(
      new Error('The push answered a rejected result whose current is another record.'),
    );
  }

  return store.transaction(async (tx) => {
    const counts: SettleCounts = { applied: 0, conflicts: 0, merged: 0, blocked: 0 };
    for (const [index, { entry, result }] of pairs.entries()) {
      await settle(tx, entry, result, index, counts);
    }
    return counts;
  });
}

export interface PushOutboxOptions {
  api: SyncApi;
  store: LocalStore;
  /** `serverTime` of the last complete pull (D-41). */
  lastPulledAt: SyncInstant;
  /** Called with what each settled batch did. */
  onBatch?: ((summary: PushSummary) => void) | undefined;
}

/**
 * Pushes the outbox, batch after batch (`nextBatch`), until no unblocked entry is left that this
 * push has not sent in its current version. An entry too large to be sent is blocked. Any error
 * (`409 full-sync-required` or `client-outdated`, `401`, `403`, `429`, network) is thrown as is:
 * the batches already settled stay settled, the others stay in the outbox.
 */
export async function pushOutbox({
  api,
  store,
  lastPulledAt,
  onBatch,
}: PushOutboxOptions): Promise<PushSummary> {
  const sent = new Set<string>();
  let summary = EMPTY_PUSH_SUMMARY;
  const add = (batch: PushSummary): void => {
    summary = addPushSummaries(summary, batch);
    onBatch?.(batch);
  };

  for (;;) {
    const batch = await store.transaction(async (tx) => {
      const next = nextBatch(await tx.listOutbox(), {
        protocolVersion: SYNC_PROTOCOL_VERSION,
        lastPulledAt,
        sent,
      });
      for (const entry of next?.tooLarge ?? []) {
        await tx.markOutboxBlocked(entry.id, entry.seq, { kind: 'too-large' });
      }
      // Marked before the call: an answer lost on the way still leaves them sent.
      for (const entry of next?.entries ?? []) await tx.markOutboxSent(entry.id, entry.seq);
      return next;
    });
    if (batch === null) return summary;
    if (batch.tooLarge.length > 0) add({ ...EMPTY_PUSH_SUMMARY, blocked: batch.tooLarge.length });
    if (batch.entries.length === 0) continue;

    for (const entry of batch.entries) sent.add(sentKeyOf(entry));
    const response = await api.push(batch.request);
    const counts = await applyPushResults(store, batch.entries, response);
    add({ batches: 1, ...counts });
  }
}
