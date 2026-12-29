// What the device alone holds: lost with a purge, unlike the rest of the log.
import type { SqlConnection } from '../db/connection';
import { inTransaction } from '../db/transaction';
import { integerOf } from './rows';

/**
 * The records written here that the server has not accepted: waiting, blocked or in conflict. One
 * with a conflict draft and a later write counts once.
 */
export function countUnsynced(connection: SqlConnection): Promise<number> {
  return inTransaction(connection, async () =>
    integerOf(
      await connection.getFirstAsync(
        `SELECT count(*) AS unsynced
         FROM (SELECT id_key FROM outbox UNION SELECT id_key FROM conflict_drafts)`,
        [],
      ),
      'unsynced',
    ),
  );
}
