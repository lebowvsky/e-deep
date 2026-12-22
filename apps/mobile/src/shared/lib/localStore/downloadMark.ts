// Whether the log was downloaded whole once. Kept apart from the sync state, which a full resync
// resets: a resync cut short must not hide a log the diver already had.
import type { SqlConnection } from '../db/connection';
import { inTransaction } from '../db/transaction';

export interface DownloadMark {
  read: () => Promise<boolean>;
  write: () => Promise<void>;
}

export function createDownloadMark(connection: SqlConnection): DownloadMark {
  return {
    read: () =>
      inTransaction(
        connection,
        async () => (await connection.getFirstAsync('SELECT id FROM downloaded', [])) !== null,
      ),
    write: () =>
      inTransaction(connection, async () => {
        await connection.runAsync('INSERT OR IGNORE INTO downloaded (id) VALUES (1)', []);
      }),
  };
}
