// The log as the screens read it: each dive joined with its site and its buddies, and its number.
import type {
  SyncBuddyRecord,
  SyncChange,
  SyncEventRecord,
  SyncLevel,
  SyncParticipationRecord,
  SyncSiteRecord,
} from '@e-deep/shared';
import { refusedFieldErrors, type DiveFormFieldErrors } from '@e-deep/client/dive-form';
import { isSyncLevel, syncIdKey as key, type OutboxServerCopy } from '@e-deep/client/sync';

import type { SqlConnection } from '../db/connection';
import { inTransaction } from '../db/transaction';
import {
  columnOf,
  integerOf,
  isStoredBlockReason,
  isStoredChange,
  isStoredDraft,
  isStoredServerCopy,
  jsonOf,
  nullableJsonOf,
  RECORD_GUARDS,
  textOf,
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
  /** Refused by the server, or in conflict with it: not sent again as they are. */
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

/**
 * A change whose dive is not in the log: deleted here and still to be sent, or deleted elsewhere while
 * it was changed here. Named by its site and its date: it has no number any more.
 */
export interface UnlistedChange {
  /** The id of the dive, in lower case. */
  id: string;
  /** `deleted-elsewhere`: the version of this device was not applied, and is kept as a draft. */
  state: 'waiting' | 'refused' | 'deleted-elsewhere';
  isDeletion: boolean;
  /** With the offset of the dive; `null` when the device no longer knows it. */
  startedAt: string | null;
  siteName: string | null;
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

// The app never queues a site alone (`saveDiveLocally`): only dives are read here.
const UNLISTED_CHANGES = `
  SELECT c.* FROM (
    SELECT id_key, seq, change, server_copy, blocked IS NOT NULL AS is_refused,
           delete_after_creation, 0 AS is_draft
      FROM outbox
    UNION ALL
    SELECT id_key, NULL, draft, NULL, 0, 0, 1
      FROM conflict_drafts WHERE id_key NOT IN (SELECT id_key FROM outbox)
  ) c
   WHERE NOT EXISTS (SELECT 1 FROM events e JOIN participations p ON p.event_key = e.id_key
                      WHERE e.id_key = c.id_key)
   ORDER BY c.is_draft, c.seq, c.id_key`;

type UnlistedDive = Pick<UnlistedChange, 'startedAt'> & { siteId: string; siteName: string | null };

/** What is still known of the dive of a change: its own version, else the server's. */
function unlistedDiveOf(change: SyncChange, copy: OutboxServerCopy): UnlistedDive | null {
  if (change.kind === 'dive') {
    const { event, site } = change.record;
    return { startedAt: event.startedAt, siteId: site.id, siteName: site.name };
  }
  if (copy?.kind !== 'dive' || copy.event === null || copy.event.deletedAt !== null) return null;
  return { startedAt: copy.event.startedAt, siteId: copy.event.siteId, siteName: null };
}

function toUnlistedChange(
  row: unknown,
  siteNames: ReadonlyMap<string, string>,
): UnlistedChange | null {
  const isDraft = integerOf(row, 'is_draft') === 1;
  const change = isDraft
    ? jsonOf(row, 'change', isStoredDraft).change
    : jsonOf(row, 'change', isStoredChange);
  if (change.kind === 'site') return null;
  const dive = unlistedDiveOf(change, nullableJsonOf(row, 'server_copy', isStoredServerCopy));
  const isRefused = integerOf(row, 'is_refused') === 1;
  return {
    id: textOf(row, 'id_key'),
    state: isDraft ? 'deleted-elsewhere' : isRefused ? 'refused' : 'waiting',
    isDeletion: change.kind === 'dive-delete' || integerOf(row, 'delete_after_creation') === 1,
    startedAt: dive?.startedAt ?? null,
    siteName: dive === null ? null : (siteNames.get(key(dive.siteId)) ?? dive.siteName),
  };
}

export function createLogbook(connection: SqlConnection): Logbook {
  const levelsIn = async (): Promise<SyncLevel[]> =>
    (await connection.getAllAsync('SELECT record FROM levels ORDER BY position', [])).map((row) =>
      jsonOf(row, 'record', isSyncLevel),
    );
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
    countChanges: () =>
      inTransaction(connection, async () => {
        const row = await connection.getFirstAsync(
          `SELECT (SELECT count(*) FROM outbox WHERE blocked IS NULL) AS waiting,
                  (SELECT count(*) FROM outbox WHERE blocked IS NOT NULL) +
                  (SELECT count(*) FROM conflict_drafts
                    WHERE id_key NOT IN (SELECT id_key FROM outbox)) AS blocked`,
          [],
        );
        return { waiting: integerOf(row, 'waiting'), blocked: integerOf(row, 'blocked') };
      }),
    readUnlistedChanges: () =>
      inTransaction(connection, async () => {
        const rows = await connection.getAllAsync(UNLISTED_CHANGES, []);
        if (rows.length === 0) return [];
        const siteNames = new Map(
          (await connection.getAllAsync('SELECT record FROM sites', [])).map((row) => {
            const site = jsonOf(row, 'record', RECORD_GUARDS.sites);
            return [key(site.id), site.name];
          }),
        );
        return rows
          .map((row) => toUnlistedChange(row, siteNames))
          .filter((change) => change !== null);
      }),
  };
}
