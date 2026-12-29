// An expired session (a 401): the diver's data stays on the device, encrypted and hidden, until they
// sign in again (§2.5 of the foundations plan). Only a purge, asked by the diver, deletes it.
import { openDiverDatabase } from '@/shared/lib/db/database';
import { closeLocalData } from '@/shared/lib/db/purge';
import { countUnsynced } from '@/shared/lib/localStore/unsynced';
import {
  clearToken,
  isLocked,
  MalformedSecureValueError,
  readDatabaseKey,
  readDiverId,
  readToken,
  writeLock,
} from '@/shared/lib/secureStore/secureStore';

export interface SessionLock {
  /** Local changes the server does not have; `null` when they could not be counted. */
  unsyncedCount: number | null;
}

/**
 * What a locked device holds, its database closed again whatever happens; `null` when nothing of it
 * can be given back (its diver id or its key is gone).
 * @throws what `readDiverId` and `openDiverDatabase` throw, or a SQLite error.
 */
export async function readLockedData(): Promise<SessionLock | null> {
  try {
    const diverId = await readDiverId();
    // Without its key the file can never be read: opening it here would replace it by an empty one,
    // then shown as kept.
    if (diverId === null || (await readDatabaseKey()) === null) return null;
    return { unsyncedCount: await countUnsynced(await openDiverDatabase(diverId)) };
  } finally {
    await closeLocalData().catch(() => undefined);
  }
}

/**
 * Marks the session expired. The lock is written before the token goes: a lock without its token is an
 * expired session, no token and no lock is a purge to finish. When the lock cannot be written the
 * token stays, and the next launch gets the same 401.
 * @throws SecureStoreError
 */
export async function markExpired(): Promise<void> {
  await writeLock();
  await clearToken();
}

/**
 * The diver whose data an expired session left on the device, `null` without any. A token still there
 * while signing in counts as a lock: `markExpired` could not write it.
 * @throws SecureStoreError, MalformedSecureValueError
 */
export async function readLockedDiverId(): Promise<string | null> {
  return (await isLocked()) || (await hasToken()) ? await readDiverId() : null;
}

/** A malformed token counts: it says nothing about the data beside it. */
async function hasToken(): Promise<boolean> {
  try {
    return (await readToken()) !== null;
  } catch (error) {
    if (error instanceof MalformedSecureValueError) return true;
    throw error;
  }
}

/**
 * Ends an expired session and keeps its data. Never rejects: in memory the data is hidden whatever
 * fails.
 */
export async function lockSession(): Promise<SessionLock | null> {
  await markExpired().catch(() => undefined);
  try {
    return await readLockedData();
  } catch {
    return { unsyncedCount: null };
  }
}
