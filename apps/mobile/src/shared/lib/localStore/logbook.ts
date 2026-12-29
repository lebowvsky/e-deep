// The log as the screens read it: each dive joined with its site and its buddies, and its number.
import type {
  SyncBuddyRecord,
  SyncEventRecord,
  SyncLevel,
  SyncParticipationRecord,
  SyncSiteRecord,
} from '@e-deep/shared';
import { isSyncLevel, syncIdKey as key, type OutboxBlockReason } from '@e-deep/client/sync';

import type { SqlConnection } from '../db/connection';
import { inTransaction } from '../db/transaction';
import {
  columnOf,
  integerOf,
  isStoredBlockReason,
  jsonOf,
  nullableJsonOf,
  RECORD_GUARDS,
} from './rows';

/** `level`: as their contact card declares it (D-21), `null` when unknown. */
export type LocalBuddy = SyncBuddyRecord & { level: SyncLevel | null };

/**
 * A dive whose local version the server does not have yet: `waiting` for the next sync, `to-fix`
 * (refused for what was entered), or `refused` (nothing entered would change the answer).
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
  /** The diver's at the time of the dive (D-09), `null` when the device does not hold it. */
  diverLevel: SyncLevel | null;
  /** `null`: as the server has it. */
  unsent: UnsentState | null;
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
}

function unsentStateOf(blocked: OutboxBlockReason | null): UnsentState {
  if (blocked === null) return 'waiting';
  const isFixable =
    blocked.kind === 'invalid' ||
    (blocked.kind === 'failed' && blocked.code === 'invalid-reference');
  return isFixable ? 'to-fix' : 'refused';
}

/** A write waiting to be sent says more than the conflict it follows. */
function unsentStateIn(row: unknown): UnsentState | null {
  if (columnOf(row, 'outbox_seq') !== null) {
    return unsentStateOf(nullableJsonOf(row, 'blocked', isStoredBlockReason));
  }
  return columnOf(row, 'draft_key') === null ? null : 'changed-elsewhere';
}

// The numbering of the API (`dive-log.service.ts`): by start instant, then by id. An id in lower
// case sorts as text like a PostgreSQL uuid.
const NUMBERED_DIVES = `
  SELECT row_number() OVER (ORDER BY e.started_at_utc, e.id_key) AS number,
         e.record AS event, p.record AS participation, s.record AS site,
         o.seq AS outbox_seq, o.blocked, d.id_key AS draft_key
    FROM events e
    JOIN participations p ON p.event_key = e.id_key
    LEFT JOIN sites s ON s.id_key = e.site_key
    LEFT JOIN outbox o ON o.id_key = e.id_key
    LEFT JOIN conflict_drafts d ON d.id_key = e.id_key
   ORDER BY number DESC`;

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
          return {
            number: integerOf(row, 'number'),
            event: jsonOf(row, 'event', RECORD_GUARDS.events),
            participation,
            site: nullableJsonOf(row, 'site', RECORD_GUARDS.sites),
            buddies: participation.buddyIds
              .map((id) => rankOf.get(key(id)))
              .filter((rank) => rank !== undefined)
              .sort((a, b) => a - b)
              .flatMap((rank) => buddies[rank] ?? []),
            diverLevel: levelOf(participation.certificationLevelId),
            unsent: unsentStateIn(row),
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
  };
}
