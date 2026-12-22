// The session steps on the device (D51, D57), without React: what is stored, in which order, and
// what is purged when something fails.
import { isApiHttpError } from '@e-deep/client/http';

import {
  DatabaseKeyMismatchError,
  DatabaseNotEncryptedError,
  openDiverDatabase,
} from '@/shared/lib/db/database';
import { hasLeftoverData, purgeLocalData, switchDiver } from '@/shared/lib/db/purge';
import {
  MalformedSecureValueError,
  readDiverId,
  readToken,
  writeToken,
} from '@/shared/lib/secureStore/secureStore';

import { fetchMe, login, logout } from '../api/authApi';
import type { SessionMe } from '../api/sessionMe';

/**
 * Signs in and prepares the device for the diver, in this order: the diver id (purging a previous
 * diver), the encrypted database, the token last. A crash between two steps leaves at worst a diver
 * id without a token (signed out at the next launch), never a token without its diver id. Any
 * failure after the sign-in purges what was written: no half session is left behind.
 * @throws AuthError, ApiError, ApiConfigurationError (the sign-in); then InvalidDiverIdError,
 * DatabaseNotEncryptedError, DatabaseKeyMismatchError, UnreadableDatabaseResetError,
 * MalformedSecureValueError, SecureStoreError, DatabasePurgeError (`switchDiver` purging another
 * diver) or another SQLite error.
 */
export async function signInDiver(email: string, password: string): Promise<SessionMe> {
  const { token, me } = await login({ email, password });
  try {
    await switchDiver(me.diver.id);
    await openDiverDatabase(me.diver.id);
    await writeToken(token);
  } catch (error) {
    // The session just opened on the API is revoked too (best effort, short timeout), so no valid
    // token outlives the purge. The first failure is the one to report; a failed purge is caught
    // again at the next sign-in.
    await logout(token).catch(() => undefined);
    await purgeLocalData().catch(() => undefined);
    throw error;
  }
  return me;
}

export type UnavailableReason =
  /** No usable answer from the API (network, timeout, 5xx, body off contract): retry later. */
  | 'network'
  /** The device storage failed (SecureStore, SQLite): retry (it may be transient), or sign out. */
  | 'storage'
  /** The session had to end, but its token may still be on the device: retry the sign-out. */
  | 'sign-out';

export type RestoredSession =
  | { status: 'signed-out' }
  | { status: 'signed-in'; me: SessionMe }
  /** `GET /api/me` answered 401: `onUnauthenticated` was called and ends the session. */
  | { status: 'session-ended' }
  /** The session could not be loaded, or could not be ended; the token is kept. */
  | { status: 'unavailable'; reason: UnavailableReason };

const SIGNED_OUT: RestoredSession = { status: 'signed-out' };

/**
 * The sign-out did not complete: the session token could not be read, or may still be on the device
 * after a failed purge. The app stays signed in (a token left behind would sign the diver back in at
 * the next launch, silently). The message holds no value.
 */
export class SignOutError extends Error {
  override readonly name = 'SignOutError';
  constructor() {
    super('The sign-out did not complete: the session token may still be on the device');
  }
}

/** True only when a successful read finds no token; a failed or malformed read proves nothing. */
async function isTokenGone(): Promise<boolean> {
  try {
    return (await readToken()) === null;
  } catch {
    return false;
  }
}

/**
 * Purges the device (D57) and concludes signed out only with proof: the purge succeeded, or, after a
 * failed one, a successful read finds no token (`purgeLocalData` deletes it first). What else a failed
 * purge left (database, key, diver id) is purged at the next launch or sign-in.
 * @throws SignOutError when the token may still be on the device.
 */
export async function purgeSession(): Promise<void> {
  try {
    await purgeLocalData();
    return;
  } catch {
    // Checked below: the token may be gone all the same.
  }
  if (!(await isTokenGone())) throw new SignOutError();
}

/**
 * Local data the app can never use, which only a purge repairs: a malformed stored value (token,
 * diver id, key), a database without SQLCipher (D57), a key that does not read the database
 * (SQLITE_NOTADB only: a transient SQLite failure is a storage failure, never purged).
 */
function isUnusableLocalData(error: unknown): boolean {
  return (
    error instanceof MalformedSecureValueError ||
    error instanceof DatabaseNotEncryptedError ||
    error instanceof DatabaseKeyMismatchError
  );
}

/**
 * Ends a session the API has not ended: its token is revoked first when there is one (best effort,
 * short timeout), so no valid token outlives the purge. Signed out only when the token is verifiably
 * gone (`purgeSession`); otherwise `unavailable` (`sign-out`), whose retry runs this again.
 */
async function endLocally(token: string | null): Promise<RestoredSession> {
  if (token !== null) await logout(token).catch(() => undefined);
  try {
    await purgeSession();
  } catch {
    return { status: 'unavailable', reason: 'sign-out' };
  }
  return SIGNED_OUT;
}

/**
 * The session at launch: none without a token (what a failed purge left behind is purged again); with
 * one, the identity is asked again (nothing of it is kept on the device outside the encrypted
 * database, D56) and the database is opened. Never throws: unusable local data is purged, any other
 * storage failure is `unavailable` (`storage`).
 */
export async function restoreSession(onUnauthenticated: () => void): Promise<RestoredSession> {
  let token: string | null;
  try {
    token = await readToken();
  } catch (error) {
    return isUnusableLocalData(error)
      ? await endLocally(null)
      : { status: 'unavailable', reason: 'storage' };
  }
  if (token === null) {
    // A diver id or a key without a token: a purge failed after deleting the token. Retried now; a
    // failure (or a failed read) is ignored, the next launch tries again.
    if (await hasLeftoverData().catch(() => false)) await purgeLocalData().catch(() => undefined);
    return SIGNED_OUT;
  }

  let me: SessionMe;
  try {
    me = await fetchMe(token, onUnauthenticated);
  } catch (error) {
    return isApiHttpError(error, 401)
      ? { status: 'session-ended' }
      : { status: 'unavailable', reason: 'network' };
  }

  try {
    // The token must belong to the diver whose data is on the device; anything else is purged.
    if ((await readDiverId()) !== me.diver.id) return await endLocally(token);
    await openDiverDatabase(me.diver.id);
  } catch (error) {
    return isUnusableLocalData(error)
      ? await endLocally(token)
      : { status: 'unavailable', reason: 'storage' };
  }
  return { status: 'signed-in', me };
}

/**
 * Signs out: the API is told when it can be (short timeout; a network failure or a 401 is ignored),
 * then everything of the diver is purged from the device. A token that cannot be read stops here,
 * nothing purged (it could not be revoked); a malformed one has nothing to revoke and is purged.
 * @throws SignOutError when the token may still be on the device (see `purgeSession`).
 */
export async function signOutDiver(): Promise<void> {
  let token: string | null;
  try {
    token = await readToken();
  } catch (error) {
    if (!(error instanceof MalformedSecureValueError)) throw new SignOutError();
    token = null;
  }
  if (token !== null) await logout(token).catch(() => undefined);
  await purgeSession();
}
