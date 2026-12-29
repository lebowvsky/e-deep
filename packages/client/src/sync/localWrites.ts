// The diver's own writes on the device (§2.4): the local rows and the outbox entry that sends them,
// in one transaction, so that a dive shown is always a dive to send, and the other way round.
import type {
  SyncBuddyRecord,
  SyncDiveBuddy,
  SyncDiveWrite,
  SyncInstant,
  SyncSiteRecord,
} from '@e-deep/shared';
import type { LocalStore, LocalStoreTransaction } from './localStore';
import { INITIAL_SYNC_STATE } from './cursor';
import { abandonLocalWrite, recordDiveDelete, recordDiveWrite } from './outbox';
import { isRestorable } from './serverCopy';
import { sameSyncId, syncIdKey } from './syncIds';
import { latestInstant, NEVER_SERVED } from './syncInstants';

const isServed = (row: { updatedAt: SyncInstant } | null): boolean =>
  row !== null && row.updatedAt !== NEVER_SERVED;

/** What the local rows of a dive hold and its write does not tell. */
export interface LocalDiveContext {
  /** Id of the local participation of a new dive; the server draws its own (D-39). */
  participationId: string;
  /** The diver's current level, kept with a new dive (D-09). */
  diverLevelId: string;
  /** The level of a contract code (`N3`), `null` when unknown. */
  levelIdOf: (code: string) => string | null;
  /** The contract code of a level, `null` when unknown. */
  levelCodeOf: (id: string) => string | null;
}

/** The base of the dive as its local rows hold it (D-41); `null` when the server has none. */
async function servedBaseOf(
  tx: LocalStoreTransaction,
  eventId: string,
): Promise<SyncInstant | null> {
  const event = await tx.read('events', eventId);
  if (event === null) return null;
  const participation = await tx.readParticipationOf(eventId);
  const base = latestInstant(event.updatedAt, participation?.updatedAt ?? NEVER_SERVED);
  return base === NEVER_SERVED ? null : base;
}

/** The row of a site the diver has just named: with the dive, the server creates it (`quick`, RG-34). */
export function newSiteRow({
  id,
  name,
  details,
}: Pick<SyncDiveWrite['site'], 'id' | 'name' | 'details'>): SyncSiteRecord {
  return {
    id,
    name,
    locality: details?.locality ?? null,
    region: details?.region ?? null,
    area: details?.area ?? null,
    latitude: details?.latitude ?? null,
    longitude: details?.longitude ?? null,
    type: details?.type ?? null,
    depthMinM: null,
    depthMaxM: null,
    accessNotes: null,
    createdVia: 'quick',
    updatedAt: NEVER_SERVED,
    deletedAt: null,
  };
}

/**
 * The levels given in the version of the dive still to be accepted, which the next one replaces: it
 * must send them too, or they would never reach the server.
 */
async function unsentLevels(
  tx: LocalStoreTransaction,
  eventId: string,
): Promise<ReadonlyMap<string, string>> {
  const change = (await tx.readOutbox(syncIdKey(eventId)))?.change;
  if (change?.kind !== 'dive') return new Map();
  return new Map(
    change.record.buddies.flatMap(({ id, levelCode }) =>
      levelCode === null ? [] : [[syncIdKey(id), levelCode] as const],
    ),
  );
}

/**
 * The buddy as the dive sends it. One the server has never served goes with the level its row holds,
 * even when the write leaves it as it is: the dive that gave it may never reach the server.
 */
function sentBuddy(
  buddy: SyncDiveBuddy,
  stored: SyncBuddyRecord | null,
  levelCodeOf: LocalDiveContext['levelCodeOf'],
): SyncDiveBuddy {
  if (isServed(stored)) return { ...buddy, isNew: false };
  const levelId = stored?.certificationLevelId ?? null;
  const known = levelId === null ? null : levelCodeOf(levelId);
  return { ...buddy, levelCode: buddy.levelCode ?? known, isNew: true };
}

/** The local row of a buddy of the dive: a `null` level code leaves the level as it is (D-21). */
function buddyRow(
  { id, firstName, lastName, levelCode }: SyncDiveBuddy,
  stored: SyncBuddyRecord | null,
  levelIdOf: LocalDiveContext['levelIdOf'],
): SyncBuddyRecord {
  const row = stored ?? {
    id,
    firstName,
    lastName,
    certificationLevelId: null,
    updatedAt: NEVER_SERVED,
    deletedAt: null,
  };
  return levelCode === null ? row : { ...row, certificationLevelId: levelIdOf(levelCode) };
}

/**
 * Saves a new or edited dive: its site and its buddies when they are new, its two rows, and its
 * outbox entry, all or nothing.
 *
 * `isNew` is decided here, whatever the caller says: a site or a buddy no pull has served yet is
 * sent as new with each dive that names it. The server creates it with the first one it accepts and
 * leaves it as is for the others, a buddy's level apart (the last one sent wins, D-21), so no dive
 * depends on the fate of another. The new site travels in
 * the dive, not in an entry of its own: the server creates both or neither.
 *
 * `dive.baseUpdatedAt`: the version the edit started from, `null` for a new dive.
 */
export function saveDiveLocally(
  store: LocalStore,
  dive: SyncDiveWrite,
  context: LocalDiveContext,
): Promise<void> {
  return store.transaction((tx) => saveDiveIn(tx, dive, context));
}

/** `saveDiveLocally`, in a transaction that does more. */
export async function saveDiveIn(
  tx: LocalStoreTransaction,
  { baseUpdatedAt, ...dive }: SyncDiveWrite,
  { participationId, diverLevelId, levelIdOf, levelCodeOf }: LocalDiveContext,
): Promise<void> {
  const eventId = dive.event.id;
  const site = await tx.read('sites', dive.site.id);
  const levels = await unsentLevels(tx, eventId);
  const buddies = await Promise.all(
    dive.buddies.map(async (buddy) => ({
      buddy: { ...buddy, levelCode: buddy.levelCode ?? levels.get(syncIdKey(buddy.id)) ?? null },
      stored: await tx.read('buddies', buddy.id),
    })),
  );
  // An edit begun before the creation was sent: it builds on what the server answered since.
  const base = baseUpdatedAt === NEVER_SERVED ? await servedBaseOf(tx, eventId) : baseUpdatedAt;
  // Before the rows: the entry takes its server copy from them.
  await recordDiveWrite(
    tx,
    {
      ...dive,
      site: { ...dive.site, isNew: !isServed(site) },
      buddies: buddies.map(({ buddy, stored }) => sentBuddy(buddy, stored, levelCodeOf)),
    },
    base,
  );

  if (site === null) await tx.upsert('sites', newSiteRow(dive.site));
  for (const { buddy, stored } of buddies) {
    const row = buddyRow(buddy, stored, levelIdOf);
    if (row !== stored) await tx.upsert('buddies', row);
  }
  const event = await tx.read('events', eventId);
  await tx.upsert('events', {
    ...dive.event,
    updatedAt: event?.updatedAt ?? NEVER_SERVED,
    deletedAt: null,
  });
  const participation = await tx.readParticipationOf(eventId);
  await tx.upsert('participations', {
    ...dive.participation,
    id: participation?.id ?? participationId,
    eventId,
    certificationLevelId: participation?.certificationLevelId ?? diverLevelId,
    buddyIds: dive.buddies.map(({ id }) => id),
    observations: dive.observations,
    updatedAt: participation?.updatedAt ?? NEVER_SERVED,
    deletedAt: null,
  });
}

/**
 * Undoes what the `dive` given up had done to the contacts: the site and the buddies it alone had
 * brought to the device go; a level it gave to a buddy of the server is no longer known, so a full
 * resync brings the server's back.
 */
export async function undoContacts(
  tx: LocalStoreTransaction,
  { site, buddies }: SyncDiveWrite,
): Promise<void> {
  const unserved = new Set<string>();
  for (const { id, levelCode } of buddies) {
    const row = await tx.read('buddies', id);
    if (row === null) continue;
    if (!isServed(row)) unserved.add(syncIdKey(id));
    else if (levelCode !== null) await tx.writeSyncState(INITIAL_SYNC_STATE);
  }
  const siteRow = await tx.read('sites', site.id);
  let isSiteUnused = siteRow !== null && !isServed(siteRow);
  if (!isSiteUnused && unserved.size === 0) return;

  for (const eventId of await tx.listIds('events')) {
    const event = await tx.read('events', eventId);
    if (event !== null && sameSyncId(event.siteId, site.id)) isSiteUnused = false;
    const participation = await tx.readParticipationOf(eventId);
    for (const id of participation?.buddyIds ?? []) unserved.delete(syncIdKey(id));
  }
  for (const id of unserved) await tx.delete('buddies', id);
  // An entry of its own: the diver edited the site, which goes on by itself.
  if (isSiteUnused && (await tx.readOutbox(site.id)) === null) await tx.delete('sites', site.id);
}

/**
 * Deletes a dive: its rows at once, and the server's with the next push. Nothing is left to send for
 * a dive never sent (`recordDiveDelete`). A no-op when the dive is already gone.
 */
export function deleteDiveLocally(store: LocalStore, eventId: string): Promise<void> {
  return store.transaction(async (tx) => {
    if ((await tx.read('events', eventId)) === null) return;
    const entry = await tx.readOutbox(eventId);
    await recordDiveDelete(tx, eventId, await servedBaseOf(tx, eventId));
    await tx.delete('events', eventId);
    // The version the server refused earlier goes with the dive.
    await tx.removeConflictDraft(eventId);
    // Should the server have them after all, the next pull brings them back.
    if (entry?.change.kind === 'dive') await undoContacts(tx, entry.change.record);
  });
}

export type AbandonOutcome =
  /** There was no refused version. */
  | 'nothing'
  /** The server's version is back in the log. */
  | 'restored'
  /** The device does not hold it: the refused values stay until the next sync brings it back. */
  | 'awaiting-sync';

/**
 * The diver gives up the version of a dive the server refused: its own comes back (see
 * `abandonLocalWrite`), without the contacts that version alone had brought. A version still to be
 * sent is left alone.
 */
export function abandonDiveLocally(store: LocalStore, eventId: string): Promise<AbandonOutcome> {
  return store.transaction(async (tx) => {
    const entry = await tx.readOutbox(eventId);
    if (entry === null || entry.blocked === null) return 'nothing';
    await abandonLocalWrite(tx, eventId);
    if (entry.change.kind === 'dive') await undoContacts(tx, entry.change.record);
    return isRestorable(entry.serverCopy) ? 'restored' : 'awaiting-sync';
  });
}
