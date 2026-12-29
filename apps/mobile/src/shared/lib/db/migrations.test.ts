import { openNodeConnection } from '../localStore/testing/nodeConnection';
import { DatabaseTooRecentError, migrateDatabase, SCHEMA_VERSION } from './migrations';

const TABLES = `SELECT name FROM sqlite_master
  WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`;

let connection: ReturnType<typeof openNodeConnection>;
beforeEach(() => {
  connection = openNodeConnection();
});
afterEach(() => {
  connection.close();
});

const versionOf = () => connection.getFirstAsync('PRAGMA user_version', []);

describe('migrateDatabase', () => {
  it('creates the schema of an empty database', async () => {
    await migrateDatabase(connection);

    expect(await connection.getAllAsync(TABLES, [])).toEqual(
      [
        'buddies',
        'conflict_drafts',
        'downloaded',
        'events',
        'form_drafts',
        'levels',
        'outbox',
        'participations',
        'profile',
        'site_merges',
        'sites',
        'sync_state',
      ].map((name) => ({ name })),
    );
    expect(await versionOf()).toEqual({ user_version: SCHEMA_VERSION });
  });

  it('changes nothing of a database up to date', async () => {
    await migrateDatabase(connection);
    await connection.runAsync('INSERT INTO sites (id_key, record) VALUES (?, ?)', ['s1', '{}']);

    await migrateDatabase(connection);

    expect(await connection.getAllAsync('SELECT * FROM sites', [])).toEqual([
      { id_key: 's1', record: '{}' },
    ]);
  });

  it('keeps the changes waiting on a device of an earlier version', async () => {
    await migrateDatabase(connection);
    // Back to version 3: the outbox without its dates.
    await connection.execAsync(
      'DROP TABLE site_merges; ALTER TABLE outbox DROP COLUMN written_at; PRAGMA user_version = 3;',
    );
    await connection.runAsync(
      `INSERT INTO outbox (id_key, change, sent, delete_after_creation) VALUES ('e1', '{}', 0, 0)`,
      [],
    );

    await migrateDatabase(connection);

    expect(await connection.getAllAsync('SELECT id_key, written_at FROM outbox', [])).toEqual([
      { id_key: 'e1', written_at: null },
    ]);
    expect(await versionOf()).toEqual({ user_version: SCHEMA_VERSION });
  });

  it('leaves nothing of a migration that fails midway', async () => {
    // In the way of one of the last statements of the script.
    await connection.execAsync('CREATE TABLE conflict_drafts (id INTEGER);');

    await expect(migrateDatabase(connection)).rejects.toThrow('conflict_drafts');

    expect(await connection.getAllAsync(TABLES, [])).toEqual([{ name: 'conflict_drafts' }]);
    expect(await versionOf()).toEqual({ user_version: 0 });
  });

  it('refuses a database written by a newer app, untouched', async () => {
    await connection.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION + 1};`);

    await expect(migrateDatabase(connection)).rejects.toThrow(DatabaseTooRecentError);

    expect(await connection.getAllAsync(TABLES, [])).toEqual([]);
  });
});
