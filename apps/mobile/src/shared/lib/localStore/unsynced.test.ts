import { migrateDatabase } from '../db/migrations';
import { openNodeConnection } from './testing/nodeConnection';
import { countUnsynced } from './unsynced';

it('counts the records waiting, blocked or in conflict, each once', async () => {
  const connection = openNodeConnection();
  await migrateDatabase(connection);
  await expect(countUnsynced(connection)).resolves.toBe(0);

  await connection.execAsync(`
    INSERT INTO outbox (id_key, change, blocked, sent, delete_after_creation)
      VALUES ('waiting', '{}', NULL, 0, 0), ('blocked', '{}', '{}', 0, 0), ('both', '{}', NULL, 0, 0);
    INSERT INTO conflict_drafts (id_key, draft) VALUES ('both', '{}'), ('conflict', '{}');
  `);

  await expect(countUnsynced(connection)).resolves.toBe(4);
  connection.close();
});
