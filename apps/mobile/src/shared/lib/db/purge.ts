import * as SQLite from 'expo-sqlite';

import { assertDiverId } from '@/shared/lib/diverId';
import {
  clearSecureStore,
  MalformedSecureValueError,
  readDiverId,
  writeDiverId,
} from '@/shared/lib/secureStore/secureStore';

import { closeDiverDatabase, databaseFileName, openDiverId } from './database';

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

/**
 * Deletes everything the signed-in diver left on the device (D57): logout, account deletion, diver
 * change, reinstall. Order: the database first, the secrets last. A crash midway then leaves at
 * worst the key and the diver id, which the next purge uses to find and delete the database; the
 * other order could leave a database whose name and key are both lost, never purged.
 */
export async function purgeLocalData(): Promise<void> {
  // The open database and the stored diver's (they differ only on /_dev/db or after a bug). A
  // malformed stored id names no file: `openDiverDatabase` refuses such an id.
  const stored = await storedDiverId();
  const diverIds = new Set<string>();
  const open = openDiverId();
  if (open !== null) diverIds.add(open);
  if (typeof stored === 'string') diverIds.add(stored);

  await closeDiverDatabase();
  for (const diverId of diverIds) await deleteDiverDatabase(diverId);
  // The query cache (TanStack) and the map tile cache are cleared here once they exist (M1, M4):
  // after the database, before the secrets.
  await clearSecureStore();
}

/**
 * D57 « changement de plongeur »: the device keeps one diver. When another one signs in, everything
 * of the previous one is purged first; then `diverId` is stored. Call it before writing the new
 * session token: the purge deletes the token.
 * @throws InvalidDiverIdError when `diverId` is not a lowercase UUID.
 */
export async function switchDiver(diverId: string): Promise<void> {
  assertDiverId(diverId);
  const stored = await storedDiverId();
  const open = openDiverId();
  const isOtherDiver =
    (stored !== null && stored !== diverId) || (open !== null && open !== diverId);
  if (isOtherDiver) await purgeLocalData();
  await writeDiverId(diverId);
}
