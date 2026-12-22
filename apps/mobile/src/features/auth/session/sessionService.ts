// The session steps on the device (D51, D57), without React: what is stored, in which order, and
// what is purged when something fails.
import { isApiHttpError } from '@e-deep/client/http';

import {
  DatabaseKeyMismatchError,
  DatabaseNotEncryptedError,
  openDiverDatabase,
} from '@/shared/lib/db/database';
import { purgeLocalData, switchDiver } from '@/shared/lib/db/purge';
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
 * @throws AuthError, ApiError, ApiConfigurationError, DatabaseNotEncryptedError, or a storage error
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
  /** The device storage failed (SecureStore, SQLite): retrying would fail again, sign out. */
  | 'storage';

export type RestoredSession =
  | { status: 'signed-out' }
  | { status: 'signed-in'; me: SessionMe }
  /** `GET /api/me` answered 401: `onUnauthenticated` was called and ends the session. */
  | { status: 'session-ended' }
  /** The session could not be loaded; the token is kept. */
  | { status: 'unavailable'; reason: UnavailableReason };

const SIGNED_OUT: RestoredSession = { status: 'signed-out' };

/**
 * Local data the app can never use, which only a purge repairs: a malformed stored value (token,
 * diver id, key), a database without SQLCipher (D57), a key that does not read the database.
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
 * short timeout), so no valid token outlives the purge. A failed purge still signs out: the token
 * goes first (`purgeLocalData`), and what is left is purged at the next sign-in.
 */
async function endLocally(token: string | null): Promise<RestoredSession> {
  if (token !== null) await logout(token).catch(() => undefined);
  await purgeLocalData().catch(() => undefined);
  return SIGNED_OUT;
}

/**
 * The session at launch: none without a token; with one, the identity is asked again (nothing of it
 * is kept on the device outside the encrypted database, D56) and the database is opened. Never
 * throws: unusable local data is purged, any other storage failure is `unavailable` (`storage`).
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
  if (token === null) return SIGNED_OUT;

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
 * then everything of the diver is purged from the device, always.
 * @throws a purge error (the API call never throws here)
 */
export async function signOutDiver(): Promise<void> {
  const token = await readToken().catch(() => null);
  if (token !== null) await logout(token).catch(() => undefined);
  await purgeLocalData();
}
