// The diver's choice between the two versions of a dive the server refused to replace (§2.4): the
// server's is in the log, theirs in a conflict draft until they choose.
import type { SyncInstant } from '@e-deep/shared';
import { INITIAL_SYNC_STATE } from './cursor';
import type { ConflictDraft, LocalStore, LocalStoreTransaction } from './localStore';
import { saveDiveIn, undoContacts, type LocalDiveContext } from './localWrites';
import { recordDiveDelete } from './outbox';
import { sameSyncId, syncIdKey } from './syncIds';

export type ConflictOutcome =
  | 'settled'
  /** Nothing was written: settled already, written again since, or no longer what the diver saw. */
  | 'gone';

/** The two versions the diver has compared: a choice only holds for them. */
export interface SeenVersions {
  /** Of the version of the server: the base of the push when theirs replaces it. */
  updatedAt: SyncInstant;
  /** `ConflictDraft.writtenAt` of their own. */
  writtenAt: number | null;
  /** Their own version is a deletion. */
  isDeletion: boolean;
}

export type ConflictLevels = Pick<LocalDiveContext, 'levelIdOf' | 'levelCodeOf'>;

/** The draft the diver saw, still to be settled: a later write of the dive goes first. */
async function openDraft(
  tx: LocalStoreTransaction,
  eventId: string,
  { writtenAt, isDeletion }: SeenVersions,
): Promise<ConflictDraft | null> {
  if ((await tx.readOutbox(syncIdKey(eventId))) !== null) return null;
  const draft = (await tx.listConflictDrafts()).find(({ id }) => sameSyncId(id, eventId));
  if (draft === undefined) return null;
  const isSeen =
    draft.writtenAt === writtenAt && (draft.change.kind === 'dive-delete') === isDeletion;
  return isSeen ? draft : null;
}

/**
 * « Réappliquer ma version »: the version of this device, or its deletion, is written over the
 * server's in the log and goes with the next push.
 *
 * The version of the server they saw is the base of the push: had the server moved on since, it
 * answers with a new conflict, never an unseen overwrite.
 */
export function reapplyConflictDraft(
  store: LocalStore,
  eventId: string,
  seen: SeenVersions,
  levels: ConflictLevels,
): Promise<ConflictOutcome> {
  return store.transaction(async (tx) => {
    const draft = await openDraft(tx, eventId, seen);
    const participation = await tx.readParticipationOf(eventId);
    if (draft === null || participation === null) return 'gone';
    const { change } = draft;
    if (change.kind === 'site') return 'gone';
    if (change.kind === 'dive-delete') {
      await recordDiveDelete(tx, eventId, seen.updatedAt);
      await tx.delete('events', eventId);
    } else {
      await saveDiveIn(
        tx,
        { ...change.record, baseUpdatedAt: seen.updatedAt },
        {
          ...levels,
          participationId: participation.id,
          diverLevelId: participation.certificationLevelId,
        },
      );
    }
    await tx.removeConflictDraft(eventId);
    return 'settled';
  });
}

/**
 * « Garder la version du serveur »: the version of this device goes, with the contacts it alone had
 * brought. The log holds the server's already, unless the push did not give it: it is then asked for.
 */
export function keepServerVersion(
  store: LocalStore,
  eventId: string,
  seen: SeenVersions,
): Promise<ConflictOutcome> {
  return store.transaction(async (tx) => {
    const draft = await openDraft(tx, eventId, seen);
    if (draft === null) return 'gone';
    await tx.removeConflictDraft(eventId);
    if (draft.change.kind === 'dive') await undoContacts(tx, draft.change.record);
    if (draft.current === null) await tx.writeSyncState(INITIAL_SYNC_STATE);
    return 'settled';
  });
}

/**
 * « J'ai compris »: the diver knows that their change of a dive no longer in the log (deleted
 * elsewhere, or purged) was not applied. It goes, with the contacts it alone had brought.
 *
 * `writtenAt`: of the change they were told about.
 */
export function dismissLostChange(
  store: LocalStore,
  eventId: string,
  writtenAt: number | null,
): Promise<ConflictOutcome> {
  return store.transaction(async (tx) => {
    // Back in the log: there is a version of the server to choose again.
    if ((await tx.readParticipationOf(eventId)) !== null) return 'gone';
    if ((await tx.readOutbox(syncIdKey(eventId))) !== null) return 'gone';
    const draft = (await tx.listConflictDrafts()).find(({ id }) => sameSyncId(id, eventId));
    if (draft === undefined || draft.writtenAt !== writtenAt) return 'gone';
    await tx.removeConflictDraft(eventId);
    if (draft.change.kind === 'dive') {
      const { record } = draft.change;
      // The full resync that found the dive purged has already brought the levels of the server back.
      const buddies =
        draft.reason === 'purged'
          ? record.buddies.map((buddy) => ({ ...buddy, levelCode: null }))
          : record.buddies;
      await undoContacts(tx, { ...record, buddies });
    }
    return 'settled';
  });
}
