// The diver's SQLCipher database (D57): one file per diver, opened with the key of SecureStore and
// refused when SQLCipher is not there. SQL runs only here and in ../localStore.
import { Directory } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';

import { assertDiverId, isDiverId } from '@/shared/lib/diverId';
import {
  drawDatabaseKey,
  readDatabaseKey,
  writeDatabaseKey,
} from '@/shared/lib/secureStore/secureStore';

import { excludeFromBackup, isExcludedFromBackup } from '../../../../modules/device-privacy';
import type { SqlConnection } from './connection';
import { migrateDatabase } from './migrations';
import { isNotADatabaseError } from './sqliteError';
import { endTransactions } from './transaction';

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
 * The database cannot be read with its key: SQLite answers SQLITE_NOTADB (a key that is not the
 * file's, or a file that is not a database). Any other SQLite failure is not this error. The message
 * holds neither the key nor the file name.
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

const DATABASE_FILE = /^diver-(.+)\.db$/;

/**
 * The divers whose database file is on the device, the one in use included.
 * @throws what the file system throws.
 */
export function storedDatabaseDivers(): string[] {
  const directory = new Directory(`file://${databaseDirectory()}`);
  if (!directory.exists) return [];
  return directory
    .list()
    .map(({ name }) => DATABASE_FILE.exec(name)?.[1])
    .filter((diverId) => diverId !== undefined)
    .filter(isDiverId);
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
export async function readCipherVersion(database: SqlConnection): Promise<string | null> {
  const row: unknown = await database.getFirstAsync('PRAGMA cipher_version', []);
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

/** An opening was asked while the diver's data is being purged. */
export class DatabasePurgingError extends Error {
  override readonly name = 'DatabasePurgingError';
  constructor() {
    super('The local data is being purged');
  }
}

let purging = false;

/**
 * Runs `purge` with every opening refused until it settles: an opening slipping between the close
 * and the deletion of the file would write to a deleted database, or create one again with a new
 * key. An opening already in progress is waited for by `closeDiverDatabase`. For `purgeLocalData`
 * only, which never runs two purges at once.
 */
export async function withOpeningsRefused(purge: () => Promise<void>): Promise<void> {
  purging = true;
  try {
    await purge();
  } finally {
    purging = false;
  }
}

/**
 * Opens the encrypted database of `diverId`, closing another diver's first, and brings its
 * schema up to date.
 * @throws InvalidDiverIdError, DatabasePurgingError, DatabaseNotEncryptedError,
 * DatabaseKeyMismatchError, UnreadableDatabaseResetError, DatabaseTooRecentError, or a SecureStore or SQLite error.
 */
export async function openDiverDatabase(diverId: string): Promise<SqlConnection> {
  // Everything up to the first `await` runs synchronously: a second call sees `current` already set.
  assertDiverId(diverId);
  if (purging) throw new DatabasePurgingError();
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

/** Closes the open database, if any, once its transactions have ended. A database whose opening failed has nothing to close. */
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
  await endTransactions(database);
  await database.closeAsync();
}

/**
 * A file left without its key (interrupted purge; on Android, a Keystore invalidated by a lock screen
 * change, after which expo-secure-store reads `null` and deletes the entry) could not be deleted. The
 * message never names the file: its name holds the diver id.
 */
export class UnreadableDatabaseResetError extends Error {
  override readonly name = 'UnreadableDatabaseResetError';
  constructor() {
    super('Could not delete a local database left without its key');
  }
}

async function openEncrypted(diverId: string): Promise<SQLite.SQLiteDatabase> {
  // Flagged before the file exists, so the database is never in a backup, even for one launch.
  excludeFromBackup(databaseDirectory());
  // Read before opening: a key error must not leave an empty database file behind.
  const stored = await readDatabaseKey();
  // A stored key that does not read the file fails (DatabaseKeyMismatchError): never replaced here.
  if (stored !== null) return openWithKey(diverId, stored);

  // No key yet: a new one is drawn in memory and stored only once it has opened the database, so a
  // failed check never leaves a key behind (the next diver would inherit it).
  const key = drawDatabaseKey();
  let database: SQLite.SQLiteDatabase;
  try {
    database = await openWithKey(diverId, key);
  } catch (error) {
    if (!(error instanceof DatabaseKeyMismatchError)) throw error;
    // Without its key the file can never be read again: replaced once, with the same new key.
    await deleteUnreadableFile(diverId);
    database = await openWithKey(diverId, key);
  }
  try {
    await writeDatabaseKey(key);
  } catch (error) {
    await database.closeAsync().catch(() => undefined);
    throw error;
  }
  return database;
}

async function deleteUnreadableFile(diverId: string): Promise<void> {
  try {
    // Deletes the `-journal`, `-wal` and `-shm` files too, on iOS and Android.
    await SQLite.deleteDatabaseAsync(databaseFileName(diverId));
  } catch {
    // The native message names the file, hence the diver id: replaced.
    throw new UnreadableDatabaseResetError();
  }
}

/** Opens, checks and migrates the file with `key`; closes it again on any failure. */
async function openWithKey(diverId: string, key: string): Promise<SQLite.SQLiteDatabase> {
  const database = await SQLite.openDatabaseAsync(databaseFileName(diverId));
  try {
    // SQLCipher only accepts the key before any other statement. A raw key (`x'…'`): 32 random
    // bytes need no key derivation, which would only slow every open down.
    await database.execAsync(`PRAGMA key = "x'${key}'";`);
    if ((await readCipherVersion(database)) === null) throw new DatabaseNotEncryptedError();
    await assertKeyReadsDatabase(database);
    await database.execAsync('PRAGMA journal_mode = WAL;');
    await database.execAsync('PRAGMA foreign_keys = ON;');
    await migrateDatabase(database);
    return database;
  } catch (error) {
    await database.closeAsync().catch(() => undefined);
    throw error;
  }
}

// SQLCipher accepts any key without an error: only the first read of the file tells a wrong one
// (SQLITE_NOTADB). Checked here, so a wrong key fails typed instead of on a later query. Any other
// failure (busy, locked, I/O, full disk) is passed on as is: it says nothing about the key, and must
// never lead to a purge.
async function assertKeyReadsDatabase(database: SQLite.SQLiteDatabase): Promise<void> {
  try {
    await database.getFirstAsync('SELECT count(*) FROM sqlite_master');
  } catch (error) {
    throw isNotADatabaseError(error) ? new DatabaseKeyMismatchError() : error;
  }
}
