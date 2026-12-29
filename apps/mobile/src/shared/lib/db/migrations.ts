// The local schema (D56): one script per version, `PRAGMA user_version` telling how many ran.
import type { SqlConnection } from './connection';
import { inTransaction } from './transaction';

/**
 * Version 1: the pulled tables, the outbox and the conflict drafts of the sync (`LocalStore`).
 *
 * Each row keeps its record whole, as JSON, beside the few columns the SQL looks up. Every `*_key`
 * is an id in lower case (`syncIdKey`); the record keeps the case it was served with.
 * `started_at_utc` orders the dives for their number (D26).
 *
 * No foreign key: a server state may be written child first (the live participation of a deleted
 * event), so the store cascades by itself.
 *
 * `outbox.seq` is AUTOINCREMENT: a value is never drawn twice, even once its entry is gone.
 */
const VERSION_1 = `
  CREATE TABLE sites (
    id_key TEXT PRIMARY KEY NOT NULL,
    record TEXT NOT NULL
  );
  CREATE TABLE buddies (
    id_key TEXT PRIMARY KEY NOT NULL,
    record TEXT NOT NULL
  );
  CREATE TABLE events (
    id_key TEXT PRIMARY KEY NOT NULL,
    site_key TEXT NOT NULL,
    started_at_utc TEXT NOT NULL,
    record TEXT NOT NULL
  );
  CREATE INDEX events_site_key ON events (site_key);
  CREATE TABLE participations (
    id_key TEXT PRIMARY KEY NOT NULL,
    event_key TEXT NOT NULL,
    record TEXT NOT NULL
  );
  CREATE INDEX participations_event_key ON participations (event_key);
  CREATE TABLE levels (
    position INTEGER PRIMARY KEY NOT NULL,
    record TEXT NOT NULL
  );
  CREATE TABLE sync_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    cursor TEXT,
    last_pulled_at TEXT
  );
  CREATE TABLE outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id_key TEXT NOT NULL UNIQUE,
    change TEXT NOT NULL,
    blocked TEXT,
    server_copy TEXT,
    sent INTEGER NOT NULL,
    delete_after_creation INTEGER NOT NULL
  );
  CREATE TABLE conflict_drafts (
    id_key TEXT PRIMARY KEY NOT NULL,
    draft TEXT NOT NULL
  );
`;

/**
 * Version 2: who is signed in, to open the log without the network (never outside this encrypted
 * database, D56), and whether the log was downloaded whole once. One row each.
 */
const VERSION_2 = `
  CREATE TABLE profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    record TEXT NOT NULL
  );
  CREATE TABLE downloaded (
    id INTEGER PRIMARY KEY CHECK (id = 1)
  );
`;

/**
 * Version 3: the entries of the dive form not saved yet. `draft_key`: `new`, or the id of the dive.
 * Health data like the rest: only here, purged with the database.
 */
const VERSION_3 = `
  CREATE TABLE form_drafts (
    draft_key TEXT PRIMARY KEY NOT NULL,
    record TEXT NOT NULL
  );
`;

/** Version 4: when each local write was made, for the diver to tell the versions of a conflict apart. */
const VERSION_4 = `
  ALTER TABLE outbox ADD COLUMN written_at INTEGER;
`;

/** Version 5: the sites merged into another on the web, still to be told to the diver. */
const VERSION_5 = `
  CREATE TABLE site_merges (
    position INTEGER PRIMARY KEY AUTOINCREMENT,
    id_key TEXT NOT NULL UNIQUE,
    into_key TEXT NOT NULL,
    record TEXT NOT NULL
  );
`;

/** In order; a script already released is never edited, a change is a new one at the end. */
const MIGRATIONS: readonly string[] = [VERSION_1, VERSION_2, VERSION_3, VERSION_4, VERSION_5];

export const SCHEMA_VERSION = MIGRATIONS.length;

/** The database was written by a newer version of the app: it is neither read nor purged. */
export class DatabaseTooRecentError extends Error {
  override readonly name = 'DatabaseTooRecentError';
  constructor() {
    super('The local database was written by a newer version of the app');
  }
}

async function readSchemaVersion(connection: SqlConnection): Promise<number> {
  const row = await connection.getFirstAsync('PRAGMA user_version', []);
  if (typeof row === 'object' && row !== null && 'user_version' in row) {
    if (typeof row.user_version === 'number') return row.user_version;
  }
  throw new Error('SQLite reports no schema version');
}

/**
 * Brings the schema to `SCHEMA_VERSION`, each version in its own transaction with its number: an
 * interrupted migration starts again from the last complete one.
 * @throws DatabaseTooRecentError, or a SQLite error.
 */
export async function migrateDatabase(connection: SqlConnection): Promise<void> {
  const current = await readSchemaVersion(connection);
  if (current > SCHEMA_VERSION) throw new DatabaseTooRecentError();
  for (const [index, script] of MIGRATIONS.entries()) {
    const version = index + 1;
    if (version <= current) continue;
    await inTransaction(connection, async () => {
      await connection.execAsync(script);
      await connection.execAsync(`PRAGMA user_version = ${version};`);
    });
  }
}
