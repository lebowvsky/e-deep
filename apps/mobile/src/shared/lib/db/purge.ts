import * as SQLite from 'expo-sqlite';

import { assertDiverId } from '@/shared/lib/diverId';
import { clearMapCache } from '@/shared/lib/mapCache';
import { queryClient } from '@/shared/lib/query/queryClient';
import {
  clearLock,
  clearSecureStore,
  clearToken,
  MalformedSecureValueError,
  readDatabaseKey,
  readDiverId,
  writeDiverId,
} from '@/shared/lib/secureStore/secureStore';

import {
  closeDiverDatabase,
  databaseFileName,
  openDiverId,
  storedDatabaseDivers,
  withOpeningsRefused,
} from './database';

/** A database file could not be deleted. The message never names it: the name holds the diver id. */
export class DatabasePurgeError extends Error {
  override readonly name = 'DatabasePurgeError';
  constructor() {
    super('Could not delete the local database');
  }
}

const MALFORMED = Symbol('malformed');

async function storedDiverId(): Promise<string | null | typeof MALFORMED> {
  try {
    return await readDiverId();
  } catch (error) {
    if (error instanceof MalformedSecureValueError) return MALFORMED;
    throw error;
  }
}

// A malformed stored key still counts: it is something a purge must delete.
async function hasStoredKey(): Promise<boolean> {
  try {
    return (await readDatabaseKey()) !== null;
  } catch (error) {
    if (error instanceof MalformedSecureValueError) return true;
    throw error;
  }
}

/**
 * Whether a diver id or a database key is stored (a malformed one counts). Without a session token,
 * that is what a failed purge left behind, to purge again.
 * @throws SecureStoreError
 */
export async function hasLeftoverData(): Promise<boolean> {
  return (await storedDiverId()) !== null || (await hasStoredKey());
}

// expo-sqlite 58 throws when the file is missing, with the same error code as a real failure on
// iOS; only the message tells them apart: "Database <name> not found" (ios/Exceptions.swift),
// "Database '<name>' not found" (android SQLExceptions.kt).
function isDatabaseNotFound(error: unknown): boolean {
  return error instanceof Error && /Database .+ not found/.test(error.message);
}

async function deleteDiverDatabase(diverId: string): Promise<void> {
  try {
    // Deletes the `-journal`, `-wal` and `-shm` files too, on iOS and Android.
    await SQLite.deleteDatabaseAsync(databaseFileName(diverId));
  } catch (error) {
    if (!isDatabaseNotFound(error)) throw new DatabasePurgeError();
  }
}

// The purge in progress, shared by every caller (sign-out, failed sign-in, diver change, launch,
// 401, /_dev/db): two purges never run side by side.
let purging: Promise<void> | null = null;

/**
 * Deletes everything a diver left on the device (D57): logout, account deletion, diver change,
 * reinstall, « Effacer les données de cet appareil ». A call made while a purge runs gets that purge. Order: the lock and the token first, so the
 * session ends even if what follows fails (a token left behind would sign the diver back in at the
 * next launch); then the database and the map tiles; the diver id and the key last. A failure midway then leaves at
 * worst the key and the diver id, which the next purge uses to find and delete the database; the
 * other order could leave a database whose name and key are both lost, never purged. Meanwhile
 * `openDiverDatabase` is refused, and a sync still running can no longer write.
 * @throws SecureStoreError, DatabasePurgeError, MapCachePurgeError
 */
export function purgeLocalData(): Promise<void> {
  if (purging === null) {
    const run = withOpeningsRefused(runPurge);
    purging = run;
    // Cleared once settled, success or failure: a failed purge is retried by the next call.
    const settle = () => {
      if (purging === run) purging = null;
    };
    run.then(settle, settle);
  }
  return purging;
}

/**
 * Closes the database, once its transactions have ended, and forgets what the screens read of it: no
 * failure may keep the log in memory. The file stays. Once closed, nothing fills the cache again.
 */
export async function closeLocalData(): Promise<void> {
  try {
    await closeDiverDatabase();
  } finally {
    queryClient.clear();
  }
}

/** Every database file on the device but the one of `keptDiverId`. */
async function deleteOtherDatabases(keptDiverId: string | null): Promise<void> {
  let diverIds: string[];
  try {
    diverIds = storedDatabaseDivers();
  } catch {
    // The native message may name a file, hence a diver.
    throw new DatabasePurgeError();
  }
  for (const diverId of diverIds) {
    if (diverId !== keptDiverId) await deleteDiverDatabase(diverId);
  }
}

async function runPurge(): Promise<void> {
  // Without the lock nor a token, a purge cut short here is finished at the next launch.
  await clearLock();
  await clearToken();
  // Closed before anything else that may fail: a sync still running must not write any more.
  const open = openDiverId();
  await closeLocalData();
  // The open database and the stored diver's (they differ only on /_dev/db or after a bug). A
  // malformed stored id names no file: `openDiverDatabase` refuses such an id.
  const stored = await storedDiverId();
  const diverIds = new Set<string>();
  if (open !== null) diverIds.add(open);
  if (typeof stored === 'string') diverIds.add(stored);
  for (const diverId of diverIds) await deleteDiverDatabase(diverId);
  // A file whose diver id and key were both lost (an invalidated Android Keystore): found by its name.
  await deleteOtherDatabases(null);
  // After the health data, before the diver id and the key: should it fail, the next purge does it.
  await clearMapCache();
  await clearSecureStore();
}

/**
 * D57 « changement de plongeur »: the device keeps one diver. When another one signs in, everything
 * of the previous one is purged first; then `diverId` is stored. A database key stored without a
 * diver id (left by an interrupted purge) is purged too: it would otherwise open the next diver's
 * database. Call it before writing the new session token: the purge deletes the token.
 * @throws InvalidDiverIdError when `diverId` is not a lowercase UUID.
 */
export async function switchDiver(diverId: string): Promise<void> {
  assertDiverId(diverId);
  const stored = await storedDiverId();
  const open = openDiverId();
  const isOtherDiver =
    (stored !== null && stored !== diverId) || (open !== null && open !== diverId);
  if (isOtherDiver || (stored === null && (await hasStoredKey()))) await purgeLocalData();
  // Another diver's file left without its id nor its key: unreadable, a failure does not matter here.
  await deleteOtherDatabases(diverId).catch(() => undefined);
  await writeDiverId(diverId);
}
