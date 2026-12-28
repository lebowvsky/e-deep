// The log as the screens read it: each dive joined with its site and its buddies, and its number.
import type {
  SyncBuddyRecord,
  SyncEventRecord,
  SyncLevel,
  SyncParticipationRecord,
  SyncSiteRecord,
} from '@e-deep/shared';
import { isSyncLevel, syncIdKey as key } from '@e-deep/client/sync';

import type { SqlConnection } from '../db/connection';
import { inTransaction } from '../db/transaction';
import { integerOf, jsonOf, RECORD_GUARDS } from './rows';

/** `level`: as their contact card declares it (D-21), `null` when unknown. */
export type LocalBuddy = SyncBuddyRecord & { level: SyncLevel | null };

/** A dive of the local base, in the records the sync wrote. */
export interface LocalDive {
  /** Rank of the dive in the whole log, the oldest being 1 (D26): computed, never stored. */
  number: number;
  event: SyncEventRecord;
  participation: SyncParticipationRecord;
  site: SyncSiteRecord;
  /** By id, as the API orders them. */
  buddies: LocalBuddy[];
  /** The diver's at the time of the dive (D-09), `null` when the device does not hold it. */
  diverLevel: SyncLevel | null;
}

export interface Logbook {
  /**
   * Every dive, the latest first, read in one transaction.
   * @throws MalformedLocalRowError
   */
  read: () => Promise<LocalDive[]>;
}

// The numbering of the API (`dive-log.service.ts`): by start instant, then by id. An id in lower
// case sorts as text like a PostgreSQL uuid.
const NUMBERED_DIVES = `
  SELECT row_number() OVER (ORDER BY e.started_at_utc, e.id_key) AS number,
         e.record AS event, p.record AS participation, s.record AS site
    FROM events e
    JOIN participations p ON p.event_key = e.id_key
    LEFT JOIN sites s ON s.id_key = e.site_key
   ORDER BY number DESC`;

export function createLogbook(connection: SqlConnection): Logbook {
  return {
    read: () =>
      inTransaction(connection, async () => {
        const levelRows = await connection.getAllAsync('SELECT record FROM levels', []);
        const levels = new Map(
          levelRows.map((row) => {
            const level = jsonOf(row, 'record', isSyncLevel);
            return [key(level.id), level];
          }),
        );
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
            site: jsonOf(row, 'site', RECORD_GUARDS.sites),
            buddies: participation.buddyIds
              .map((id) => rankOf.get(key(id)))
              .filter((rank) => rank !== undefined)
              .sort((a, b) => a - b)
              .flatMap((rank) => buddies[rank] ?? []),
            diverLevel: levelOf(participation.certificationLevelId),
          };
        });
      }),
  };
}
