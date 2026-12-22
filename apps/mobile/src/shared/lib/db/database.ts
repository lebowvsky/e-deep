// The diver's SQLCipher database (D57): one file per diver, opened with the key of SecureStore and
// refused when SQLCipher is not there. The only place, with purge.ts, that runs SQL.
import * as SQLite from 'expo-sqlite';

import { assertDiverId } from '@/shared/lib/diverId';
import { readOrCreateDatabaseKey } from '@/shared/lib/secureStore/secureStore';

import { excludeFromBackup, isExcludedFromBackup } from '../../../../modules/device-privacy';

/**
 * `PRAGMA cipher_version` is empty: SQLite runs without SQLCipher and has ignored `PRAGMA key`
 * without an error, so the database would be written in clear (D57).
 */
export class DatabaseNotEncryptedError extends Error {
  override readonly name = 'DatabaseNotEncryptedError';
  constructor() {
    super('SQLCipher is not available: the database would not be encrypted');
  }
}

/**
 * The database cannot be read with the stored key (a key that is not the file's, or a file that is
 * not a database). The message holds neither the key nor the file name.
 */
export class DatabaseKeyMismatchError extends Error {
  override readonly name = 'DatabaseKeyMismatchError';
  constructor() {
    super('The local database cannot be read with the stored key');
  }
}

export function databaseFileName(diverId: string): string {
  return `diver-${assertDiverId(diverId)}.db`;
}

/** The directory of expo-sqlite's databases (Documents/SQLite on iOS), as a plain path. */
export function databaseDirectory(): string {
  // Typed `any` by expo-sqlite: checked here.
  const directory: unknown = SQLite.defaultDatabaseDirectory;
  if (typeof directory !== 'string' || directory === '') {
    throw new Error('expo-sqlite reports no database directory');
  }
  return directory;
}

/** The database directory and whether iOS excludes it from iCloud (`null` on Android). */
export function databaseBackupStatus(): { directory: string; excludedFromBackup: boolean | null } {
  const directory = databaseDirectory();
  return { directory, excludedFromBackup: isExcludedFromBackup(directory) };
}

/** The SQLCipher version, or `null` when SQLite runs without SQLCipher. */
export async function readCipherVersion(database: SQLite.SQLiteDatabase): Promise<string | null> {
  const row: unknown = await database.getFirstAsync('PRAGMA cipher_version');
  if (typeof row !== 'object' || row === null || !('cipher_version' in row)) return null;
  const version = row.cipher_version;
  return typeof version === 'string' && version !== '' ? version : null;
}

interface OpenDatabase {
  readonly diverId: string;
  readonly database: Promise<SQLite.SQLiteDatabase>;
}

// The database in use, kept as a promise so that two concurrent opens share one connection.
let current: OpenDatabase | null = null;

/** The diver whose database is open (or opening), `null` when none. */
export function openDiverId(): string | null {
  return current?.diverId ?? null;
}

/**
 * Opens the encrypted database of `diverId`, closing another diver's first. No schema yet (M1+).
 * @throws InvalidDiverIdError, DatabaseNotEncryptedError, DatabaseKeyMismatchError, or a SecureStore
 * or SQLite error.
 */
export async function openDiverDatabase(diverId: string): Promise<SQLite.SQLiteDatabase> {
  // Everything up to the first `await` runs synchronously: a second call sees `current` already set.
  assertDiverId(diverId);
  if (current?.diverId === diverId) return current.database;

  const previous = current;
  const database = (async () => {
    if (previous !== null) await closeQuietly(previous);
    return openEncrypted(diverId);
  })();
  const opening: OpenDatabase = { diverId, database };
  current = opening;
  database.catch(() => {
    if (current === opening) current = null;
  });
  return database;
}

/** Closes the open database, if any. A database whose opening failed has nothing to close. */
export async function closeDiverDatabase(): Promise<void> {
  const open = current;
  current = null;
  if (open !== null) await closeQuietly(open);
}

async function closeQuietly(open: OpenDatabase): Promise<void> {
  let database: SQLite.SQLiteDatabase;
  try {
    database = await open.database;
  } catch {
    return;
  }
  await database.closeAsync();
}

async function openEncrypted(diverId: string): Promise<SQLite.SQLiteDatabase> {
  // Flagged before the file exists, so the database is never in a backup, even for one launch.
  excludeFromBackup(databaseDirectory());
  // Read before opening: a key error must not leave an empty database file behind.
  const key = await readOrCreateDatabaseKey();
  const database = await SQLite.openDatabaseAsync(databaseFileName(diverId));
  try {
    // SQLCipher only accepts the key before any other statement. A raw key (`x'…'`): 32 random
    // bytes need no key derivation, which would only slow every open down.
    await database.execAsync(`PRAGMA key = "x'${key}'";`);
    if ((await readCipherVersion(database)) === null) throw new DatabaseNotEncryptedError();
    await assertKeyReadsDatabase(database);
    await database.execAsync('PRAGMA journal_mode = WAL;');
    await database.execAsync('PRAGMA foreign_keys = ON;');
    return database;
  } catch (error) {
    await database.closeAsync().catch(() => undefined);
    throw error;
  }
}

// SQLCipher accepts any key without an error: only the first read of the file tells a wrong one
// ("file is not a database"). Checked here, so a wrong key fails typed instead of on a later query.
async function assertKeyReadsDatabase(database: SQLite.SQLiteDatabase): Promise<void> {
  try {
    await database.getFirstAsync('SELECT count(*) FROM sqlite_master');
  } catch {
    throw new DatabaseKeyMismatchError();
  }
}
