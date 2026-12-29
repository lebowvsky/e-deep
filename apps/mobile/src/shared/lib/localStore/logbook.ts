// The log as the screens read it: each dive joined with its site and its buddies, and its number.
import type {
  SyncBuddyRecord,
  SyncChange,
  SyncDiveBuddy,
  SyncEventRecord,
  SyncLevel,
  SyncParticipationRecord,
  SyncSiteRecord,
} from '@e-deep/shared';
import { refusedFieldErrors, type DiveFormFieldErrors } from '@e-deep/client/dive-form';
import {
  isSyncLevel,
  NEVER_SERVED,
  newSiteRow,
  syncIdKey as key,
  type OutboxServerCopy,
} from '@e-deep/client/sync';

import type { SqlConnection } from '../db/connection';
import { inTransaction } from '../db/transaction';
import {
  columnOf,
  integerOf,
  isSiteMerge,
  isStoredBlockReason,
  isStoredChange,
  isStoredServerCopy,
  jsonOf,
  nullableJsonOf,
  RECORD_GUARDS,
  textOf,
  toConflictDraft,
} from './rows';

/** `level`: as their contact card declares it (D-21), `null` when unknown. */
export type LocalBuddy = SyncBuddyRecord & { level: SyncLevel | null };

/**
 * A dive whose local version the server does not have yet: `waiting` for the next sync, `to-fix`
 * (refused for what was entered, `LocalDive.toFix`), or `refused` (nothing entered would change the
 * answer).
 * `changed-elsewhere`: the server's version is shown, the change made here, a deletion included,
 * was not applied and is kept as a conflict draft.
 */
export type UnsentState = 'waiting' | 'to-fix' | 'refused' | 'changed-elsewhere';

/** The local changes not on the server, deleted dives included. */
export interface LocalChanges {
  waiting: number;
  /** Refused by the server, or in conflict with a dive of the log: not sent again as they are. */
  blocked: number;
}

/** A dive of the local base, in the records the sync wrote. */
export interface LocalDive {
  /** Rank of the dive in the whole log, the oldest being 1 (D26): computed, never stored. */
  number: number;
  event: SyncEventRecord;
  participation: SyncParticipationRecord;
  /**
   * `null` until the next pull: a conflict brings the server's version of a dive, which may name a
   * site this device has never received.
   */
  site: SyncSiteRecord | null;
  /** By id, as the API orders them. */
  buddies: LocalBuddy[];
  /**
   * Ids of the buddies the device does not hold: not received yet, or deleted elsewhere and named
   * by a version the server refused.
   */
  missingBuddyIds: string[];
  /** The diver's at the time of the dive (D-09), `null` when the device does not hold it. */
  diverLevel: SyncLevel | null;
  /** `null`: as the server has it. */
  unsent: UnsentState | null;
  /** The fields the server refused, with what to do; `null` unless `to-fix`. */
  toFix: DiveFormFieldErrors | null;
  /** The server has a version of the dive, to come back to. */
  isServed: boolean;
}

/** A dive out of the log, named by its site and its date: it has no number any more. */
interface UnlistedDive {
  /** Its id, in lower case. */
  id: string;
  /** With the offset of the dive; `null` when the device no longer knows it. */
  startedAt: string | null;
  siteName: string | null;
  /** The change made here deletes it. */
  isDeletion: boolean;
}

/** A change still to be sent, or refused, whose dive is not in the log: mostly deleted here. */
export interface UnlistedChange extends UnlistedDive {
  state: 'waiting' | 'refused';
}

/** A change made here that will never be applied, its dive being gone: to be told once (screen 63). */
export interface LostChange extends UnlistedDive {
  /** `purged`: gone from the server while the device was offline for too long. */
  reason: 'deleted-elsewhere' | 'purged';
  /** Epoch milliseconds, on the clock of the device; `null` when it was not kept. */
  writtenAt: number | null;
}

/** A site merged into another on the web, to be told once (screen 63). */
export interface MergedSite {
  /** Of the site that is gone. */
  id: string;
  name: string;
  into: { id: string; name: string };
  /** The diver has dives on the site that stays. */
  hasDives: boolean;
}

/** The version of this device of a dive changed elsewhere, waiting for the diver's choice. */
export interface LocalConflict {
  /** `null`: the diver deleted the dive here. */
  mine: LocalDive | null;
  /** Epoch milliseconds, on the clock of the device; `null` when it was not kept. */
  writtenAt: number | null;
  /**
   * The levels this version gives to buddies the server already has. The device no longer knows the
   * server's: their rows hold the level given here (D-21).
   */
  givenLevels: ReadonlyArray<{ firstName: string; lastName: string; levelCode: string }>;
}

export interface Logbook {
  /**
   * Every dive, the latest first, read in one transaction.
   * @throws MalformedLocalRowError
   */
  read: () => Promise<LocalDive[]>;
  /**
   * Every site of the diver, dived or not, in no particular order.
   * @throws MalformedLocalRowError
   */
  readSites: () => Promise<SyncSiteRecord[]>;
  /**
   * The certification levels, inactive ones included.
   * @throws MalformedLocalRowError
   */
  readLevels: () => Promise<SyncLevel[]>;
  countChanges: () => Promise<LocalChanges>;
  /**
   * The changes `countChanges` counts and `read` does not show, the oldest first.
   * @throws MalformedLocalRowError
   */
  readUnlistedChanges: () => Promise<UnlistedChange[]>;
  /**
   * The changes lost with their dives, until the diver has read it; not in `countChanges`.
   * @throws MalformedLocalRowError
   */
  readLostChanges: () => Promise<LostChange[]>;
  /**
   * The merges of sites, until the diver has read them, the oldest first; none before the site that
   * stays has come, nor once it is gone.
   * @throws MalformedLocalRowError
   */
  readMergedSites: () => Promise<MergedSite[]>;
  /**
   * What the diver has to choose about a dive of the log; `null` when there is nothing (any more).
   * @throws MalformedLocalRowError
   */
  readConflict: (diveId: string) => Promise<LocalConflict | null>;
}

/** A write waiting to be sent says more than the conflict it follows. */
function unsentIn(
  row: unknown,
  team: 'alone' | 'known' | 'missing',
): Pick<LocalDive, 'unsent' | 'toFix' | 'isServed'> {
  if (columnOf(row, 'outbox_seq') === null) {
    const unsent = columnOf(row, 'draft_key') === null ? null : 'changed-elsewhere';
    return { unsent, toFix: null, isServed: true };
  }
  const isServed = columnOf(row, 'is_served') === 1;
  const blocked = nullableJsonOf(row, 'blocked', isStoredBlockReason);
  if (blocked === null) return { unsent: 'waiting', toFix: null, isServed };
  const toFix = refusedFieldErrors(blocked, team);
  return { unsent: toFix === null ? 'refused' : 'to-fix', toFix, isServed };
}

/**
 * The team of a dive as the server refused it: deleting a buddy takes them out of the
 * participations of the device, not out of what it sent.
 */
function refusedBuddyIds(row: unknown): string[] {
  const change = nullableJsonOf(row, 'refused_change', isStoredChange);
  return change?.kind === 'dive' ? change.record.buddies.map(({ id }) => id) : [];
}

function teamStateOf(buddyIds: readonly string[], missing: readonly string[]) {
  if (missing.length > 0) return 'missing';
  return buddyIds.length === 0 ? 'alone' : 'known';
}

// The numbering of the API (`dive-log.service.ts`): by start instant, then by id. An id in lower
// case sorts as text like a PostgreSQL uuid.
const NUMBERED_DIVES = `
  SELECT row_number() OVER (ORDER BY e.started_at_utc, e.id_key) AS number,
         e.record AS event, p.record AS participation, s.record AS site,
         o.seq AS outbox_seq, o.blocked, o.server_copy IS NOT NULL AS is_served,
         CASE WHEN o.blocked IS NOT NULL THEN o.change END AS refused_change,
         d.id_key AS draft_key
    FROM events e
    JOIN participations p ON p.event_key = e.id_key
    LEFT JOIN sites s ON s.id_key = e.site_key
    LEFT JOIN outbox o ON o.id_key = e.id_key
    LEFT JOIN conflict_drafts d ON d.id_key = e.id_key
   ORDER BY number DESC`;

/** The dives the log shows. */
const LISTED_IDS = `
  SELECT e.id_key FROM events e JOIN participations p ON p.event_key = e.id_key`;

// The app never queues a site alone (`saveDiveLocally`): only dives are read here.
const UNLISTED_CHANGES = `
  SELECT id_key, change, server_copy, blocked IS NOT NULL AS is_refused, delete_after_creation
    FROM outbox
   WHERE id_key NOT IN (${LISTED_IDS})
   ORDER BY seq`;

// A dive written again since has its entry in the outbox: its result decides.
const LOST_CHANGES = `
  SELECT id_key, draft FROM conflict_drafts
   WHERE id_key NOT IN (SELECT id_key FROM outbox) AND id_key NOT IN (${LISTED_IDS})
   ORDER BY id_key`;

type KnownDive = Pick<UnlistedDive, 'startedAt'> & { siteId: string; siteName: string | null };

/** What is still known of the dive of a change: its own version, else the server's. */
function knownDiveOf(change: SyncChange, copy: OutboxServerCopy): KnownDive | null {
  if (change.kind === 'dive') {
    const { event, site } = change.record;
    return { startedAt: event.startedAt, siteId: site.id, siteName: site.name };
  }
  if (copy?.kind !== 'dive' || copy.event === null || copy.event.deletedAt !== null) return null;
  return { startedAt: copy.event.startedAt, siteId: copy.event.siteId, siteName: null };
}

const namesOf = (dive: KnownDive | null, siteNames: ReadonlyMap<string, string>) => ({
  startedAt: dive?.startedAt ?? null,
  siteName: dive === null ? null : (siteNames.get(key(dive.siteId)) ?? dive.siteName),
});

function toUnlistedChange(
  row: unknown,
  siteNames: ReadonlyMap<string, string>,
): UnlistedChange | null {
  const change = jsonOf(row, 'change', isStoredChange);
  if (change.kind === 'site') return null;
  const dive = knownDiveOf(change, nullableJsonOf(row, 'server_copy', isStoredServerCopy));
  return {
    id: textOf(row, 'id_key'),
    state: integerOf(row, 'is_refused') === 1 ? 'refused' : 'waiting',
    isDeletion: change.kind === 'dive-delete' || integerOf(row, 'delete_after_creation') === 1,
    ...namesOf(dive, siteNames),
  };
}

function toLostChange(row: unknown, siteNames: ReadonlyMap<string, string>): LostChange | null {
  const { change, reason, current, writtenAt } = toConflictDraft(row, 'draft');
  if (change.kind === 'site') return null;
  return {
    id: textOf(row, 'id_key'),
    reason: reason === 'purged' ? 'purged' : 'deleted-elsewhere',
    isDeletion: change.kind === 'dive-delete',
    writtenAt,
    ...namesOf(knownDiveOf(change, current), siteNames),
  };
}

const MERGED_SITES = `
  SELECT m.record, s.record AS site,
         EXISTS (SELECT 1 FROM events e WHERE e.site_key = m.into_key) AS has_dives
    FROM site_merges m
    JOIN sites s ON s.id_key = m.into_key
   ORDER BY m.position`;

const CONFLICT = `
  SELECT d.draft, p.record AS participation
    FROM conflict_drafts d
    JOIN participations p ON p.event_key = d.id_key
   WHERE d.id_key = ? AND d.id_key NOT IN (SELECT id_key FROM outbox)`;

/** A buddy as the version of this device names them: with their own row while the device has it. */
function namedBuddy(
  { id, firstName, lastName, levelCode }: SyncDiveBuddy,
  row: SyncBuddyRecord | null,
  levels: readonly SyncLevel[],
): LocalBuddy {
  const buddy = row ?? {
    id,
    firstName,
    lastName,
    certificationLevelId: null,
    updatedAt: NEVER_SERVED,
    deletedAt: null,
  };
  const level =
    levels.find((known) =>
      levelCode === null ? known.id === buddy.certificationLevelId : known.code === levelCode,
    ) ?? null;
  return { ...buddy, level };
}

export function createLogbook(connection: SqlConnection): Logbook {
  const levelsIn = async (): Promise<SyncLevel[]> =>
    (await connection.getAllAsync('SELECT record FROM levels ORDER BY position', [])).map((row) =>
      jsonOf(row, 'record', isSyncLevel),
    );
  /** The rows of `sql`, named with the sites of the device. */
  const readNamed = <T>(
    sql: string,
    toItem: (row: unknown, siteNames: ReadonlyMap<string, string>) => T | null,
  ): Promise<T[]> =>
    inTransaction(connection, async () => {
      const rows = await connection.getAllAsync(sql, []);
      if (rows.length === 0) return [];
      const siteNames = new Map(
        (await connection.getAllAsync('SELECT record FROM sites', [])).map((row) => {
          const site = jsonOf(row, 'record', RECORD_GUARDS.sites);
          return [key(site.id), site.name];
        }),
      );
      return rows.map((row) => toItem(row, siteNames)).filter((item) => item !== null);
    });
  return {
    readSites: () =>
      inTransaction(connection, async () =>
        (await connection.getAllAsync('SELECT record FROM sites', [])).map((row) =>
          jsonOf(row, 'record', RECORD_GUARDS.sites),
        ),
      ),
    readLevels: () => inTransaction(connection, levelsIn),
    read: () =>
      inTransaction(connection, async () => {
        const levels = new Map((await levelsIn()).map((level) => [key(level.id), level]));
        const levelOf = (id: string | null) => (id === null ? null : (levels.get(key(id)) ?? null));
        const buddyRows = await connection.getAllAsync(
          'SELECT record FROM buddies ORDER BY id_key',
          [],
        );
        const buddies = buddyRows.map((row): LocalBuddy => {
          const buddy = jsonOf(row, 'record', RECORD_GUARDS.buddies);
          return { ...buddy, level: levelOf(buddy.certificationLevelId) };
        });
        const rankOf = new Map(buddies.map((buddy, rank) => [key(buddy.id), rank]));
        const rows = await connection.getAllAsync(NUMBERED_DIVES, []);
        return rows.map((row) => {
          const participation = jsonOf(row, 'participation', RECORD_GUARDS.participations);
          const { buddyIds } = participation;
          const missingBuddyIds = [...buddyIds, ...refusedBuddyIds(row)].filter(
            (id, index, ids) =>
              !rankOf.has(key(id)) && ids.findIndex((other) => key(other) === key(id)) === index,
          );
          return {
            number: integerOf(row, 'number'),
            event: jsonOf(row, 'event', RECORD_GUARDS.events),
            participation,
            site: nullableJsonOf(row, 'site', RECORD_GUARDS.sites),
            buddies: buddyIds
              .map((id) => rankOf.get(key(id)))
              .filter((rank) => rank !== undefined)
              .sort((a, b) => a - b)
              .flatMap((rank) => buddies[rank] ?? []),
            missingBuddyIds,
            diverLevel: levelOf(participation.certificationLevelId),
            ...unsentIn(row, teamStateOf(buddyIds, missingBuddyIds)),
          };
        });
      }),
    readConflict: (diveId) =>
      inTransaction(connection, async () => {
        const row = await connection.getFirstAsync(CONFLICT, [key(diveId)]);
        if (row === null) return null;
        const { change, writtenAt } = toConflictDraft(row, 'draft');
        if (change.kind === 'site') return null;
        if (change.kind === 'dive-delete') return { mine: null, writtenAt, givenLevels: [] };

        const { event, participation, observations, site, buddies } = change.record;
        const levels = await levelsIn();
        const served = jsonOf(row, 'participation', RECORD_GUARDS.participations);
        const siteRow = await connection.getFirstAsync(
          'SELECT record FROM sites WHERE id_key = ?',
          [key(site.id)],
        );
        const named: LocalBuddy[] = [];
        const givenLevels: Array<LocalConflict['givenLevels'][number]> = [];
        for (const buddy of buddies) {
          const buddyRow = await connection.getFirstAsync(
            'SELECT record FROM buddies WHERE id_key = ?',
            [key(buddy.id)],
          );
          const known =
            buddyRow === null ? null : jsonOf(buddyRow, 'record', RECORD_GUARDS.buddies);
          const shown = namedBuddy(buddy, known, levels);
          named.push(shown);
          const { firstName, lastName } = shown;
          const { levelCode } = buddy;
          if (levelCode !== null && shown.updatedAt !== NEVER_SERVED) {
            givenLevels.push({ firstName, lastName, levelCode });
          }
        }
        const { updatedAt } = served;
        return {
          writtenAt,
          givenLevels,
          mine: {
            // The numbers of the log count the version of the server.
            number: 0,
            event: { ...event, updatedAt, deletedAt: null },
            participation: {
              ...served,
              ...participation,
              buddyIds: buddies.map(({ id }) => id),
              observations,
            },
            site:
              siteRow === null ? newSiteRow(site) : jsonOf(siteRow, 'record', RECORD_GUARDS.sites),
            buddies: named.sort((a, b) => (key(a.id) < key(b.id) ? -1 : 1)),
            missingBuddyIds: [],
            diverLevel: levels.find(({ id }) => id === served.certificationLevelId) ?? null,
            unsent: null,
            toFix: null,
            isServed: true,
          },
        };
      }),
    countChanges: () =>
      inTransaction(connection, async () => {
        const row = await connection.getFirstAsync(
          `SELECT (SELECT count(*) FROM outbox WHERE blocked IS NULL) AS waiting,
                  (SELECT count(*) FROM outbox WHERE blocked IS NOT NULL) +
                  (SELECT count(*) FROM conflict_drafts
                    WHERE id_key NOT IN (SELECT id_key FROM outbox)
                      AND id_key IN (${LISTED_IDS})) AS blocked`,
          [],
        );
        return { waiting: integerOf(row, 'waiting'), blocked: integerOf(row, 'blocked') };
      }),
    readUnlistedChanges: () => readNamed(UNLISTED_CHANGES, toUnlistedChange),
    readLostChanges: () => readNamed(LOST_CHANGES, toLostChange),
    readMergedSites: () =>
      inTransaction(connection, async () =>
        (await connection.getAllAsync(MERGED_SITES, [])).map((row) => {
          const { id, name } = jsonOf(row, 'record', isSiteMerge);
          const into = jsonOf(row, 'site', RECORD_GUARDS.sites);
          const hasDives = integerOf(row, 'has_dives') === 1;
          return { id, name, into: { id: into.id, name: into.name }, hasDives };
        }),
      ),
  };
}
