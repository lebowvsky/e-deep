import { migrateDatabase } from '@/shared/lib/db/migrations';
import { openNodeConnection } from '@/shared/lib/localStore/testing/nodeConnection';

import { checkLocalStore } from './checkLocalStore';

describe('checkLocalStore', () => {
  it('passes on a working database, and leaves nothing behind', async () => {
    const connection = openNodeConnection();
    await migrateDatabase(connection);

    await expect(checkLocalStore(connection)).resolves.toBe(true);

    for (const table of ['sites', 'buddies', 'outbox']) {
      expect(await connection.getAllAsync(`SELECT * FROM ${table}`, [])).toEqual([]);
    }
    connection.close();
  });

  it('passes a SQLite failure on', async () => {
    const connection = openNodeConnection();

    await expect(checkLocalStore(connection)).rejects.toThrow('no such table');
    connection.close();
  });
});
