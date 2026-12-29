// The session steps on the device (D51, D57), without React: what is stored, in which order, and
// what is purged when something fails.
import { ApiError, isApiHttpError } from '@e-deep/client/http';
import { AuthError, isAuthFailure } from '@e-deep/client/session';
import type { HealthPolicyVersion } from '@e-deep/shared';

import type { SqlConnection } from '@/shared/lib/db/connection';
import { DatabaseKeyMismatchError, openDiverDatabase } from '@/shared/lib/db/database';
import {
  closeLocalData,
  hasLeftoverData,
  purgeLocalData,
  switchDiver,
} from '@/shared/lib/db/purge';
import { readStoredProfile, writeStoredProfile } from '@/shared/lib/localStore/storedProfile';
import {
  clearLock,
  clearToken,
  isLocked,
  MalformedSecureValueError,
  readDiverId,
  readToken,
  writeToken,
} from '@/shared/lib/secureStore/secureStore';

import {
  deleteAccount,
  fetchMe,
  login,
  logout,
  logoutEverywhere,
  postConsent,
} from '../api/authApi';
import { isSessionMe, toStoredProfile, type SessionMe } from '../api/sessionMe';
import {
  lockSession,
  markExpired,
  readLockedData,
  readLockedDiverId,
  type SessionLock,
} from './sessionLock';

/** Who is signed in, and their open database. */
export interface OpenSession {
  me: SessionMe;
  connection: SqlConnection;
}

/**
 * Signs in and prepares the device for the diver, in this order: the diver id (purging a previous
 * diver), the encrypted database and the profile it keeps, the token, and the lock of an expired
 * session last. A crash between two steps leaves at worst a diver id without a token (signed out at
 * the next launch) or a session still locked, never a token without its diver id.
 *
 * Data kept by an expired session: another diver only takes its place once `confirmDiverChange`
 * agrees; otherwise the new session is revoked, nothing changes and the result is `null`.
 *
 * Any failure after the sign-in revokes the new session. It also purges what was written, no half
 * session is left behind, unless the device holds this diver's own locked data: that stays locked,
 * and is only purged when it can never be read again.
 * @throws AuthError, ApiError, ApiConfigurationError (the sign-in); then InvalidDiverIdError,
 * DatabaseNotEncryptedError, DatabaseKeyMismatchError, UnreadableDatabaseResetError,
 * MalformedSecureValueError, SecureStoreError, DatabasePurgeError (`switchDiver` purging another
 * diver) or another SQLite error.
 */
export async function signInDiver(
  email: string,
  password: string,
  confirmDiverChange: () => Promise<boolean>,
): Promise<OpenSession | null> {
  const { token, me } = await login({ email, password });
  // Until it is known whose data the device holds, none of it may be purged.
  let keepsData = true;
  try {
    const lockedDiverId = await readLockedDiverId();
    keepsData = lockedDiverId === me.diver.id;
    if (lockedDiverId !== null && !keepsData && !(await confirmDiverChange())) {
      await logout(token).catch(() => undefined);
      return null;
    }
    await switchDiver(me.diver.id);
    const connection = await openDiverDatabase(me.diver.id);
    await writeStoredProfile(connection, toStoredProfile(me));
    await writeToken(token);
    await clearLock();
    return { me, connection };
  } catch (error) {
    // The session just opened on the API is revoked too (best effort, short timeout), so no valid
    // token outlives the purge. The first failure is the one to report; a failed purge is caught
    // again at the next sign-in.
    await logout(token).catch(() => undefined);
    if (keepsData && !isLostLocalData(error)) {
      await markExpired().catch(() => undefined);
      await closeLocalData().catch(() => undefined);
    } else {
      await purgeLocalData().catch(() => undefined);
    }
    throw error;
  }
}

export type UnavailableReason =
  /** No usable answer from the API (network, timeout, 5xx, body off contract): retry later. */
  | 'network'
  /** The device storage failed (SecureStore, SQLite): retry (it may be transient), or sign out. */
  | 'storage'
  /** The session had to end, but its token may still be on the device: retry the sign-out. */
  | 'sign-out';

export type RestoredSession =
  /** `lock`: the last session expired, its data is kept for the diver who signs in again. */
  | { status: 'signed-out'; lock: SessionLock | null }
  | ({ status: 'signed-in' } & OpenSession)
  /** `GET /api/me` answered 401: `onUnauthenticated` was called and ends the session. */
  | { status: 'session-ended' }
  /** The session could not be loaded, or could not be ended; the token is kept. */
  | { status: 'unavailable'; reason: UnavailableReason };

const SIGNED_OUT: RestoredSession = { status: 'signed-out', lock: null };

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
 * Local data no version of the app could ever read, which only a purge repairs: a malformed stored
 * value (token, diver id, key), or a key that is not the database's (SQLITE_NOTADB only: a transient
 * SQLite failure is a storage failure, never purged). A build without SQLCipher refuses the database
 * (D57) and leaves the file as it is: the next build reads it.
 */
function isLostLocalData(error: unknown): boolean {
  return error instanceof MalformedSecureValueError || error instanceof DatabaseKeyMismatchError;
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

/** The session that expired in an earlier run; its data is purged only when it can never be read. */
async function restoreLock(): Promise<RestoredSession> {
  // A sign-in cut short just before it removed the lock leaves a valid token: revoked, in the
  // background, once off the device.
  const token = await readToken().catch(() => null);
  await clearToken().catch(() => undefined);
  if (token !== null) void logout(token).catch(() => undefined);
  try {
    const lock = await readLockedData();
    return lock === null ? await endLocally(null) : { status: 'signed-out', lock };
  } catch (error) {
    return isLostLocalData(error)
      ? await endLocally(null)
      : { status: 'signed-out', lock: { unsyncedCount: null } };
  }
}

/**
 * The session at launch: none without a token (what a failed purge left behind is purged again); with
 * one, the stored diver's database is opened. The profile it holds signs in at once, without the
 * network: the caller then runs `checkSession`. Without a usable profile the API is asked first.
 * Never throws: lost local data is purged, any other storage failure is `unavailable`
 * (`storage`).
 */
export async function restoreSession(onUnauthenticated: () => void): Promise<RestoredSession> {
  let token: string | null;
  try {
    // Before the token, which an expired session may have kept (`lockSession`).
    if (await isLocked()) return await restoreLock();
    token = await readToken();
  } catch (error) {
    if (!(error instanceof MalformedSecureValueError)) {
      return { status: 'unavailable', reason: 'storage' };
    }
    // Only the token is lost: the diver signs in again and finds their data.
    const lock = await lockSession();
    return lock === null ? await endLocally(null) : { status: 'signed-out', lock };
  }
  if (token === null) {
    // A diver id or a key without a token: a purge failed after deleting the token. Retried now; a
    // failure (or a failed read) is ignored, the next launch tries again.
    if (await hasLeftoverData().catch(() => false)) await purgeLocalData().catch(() => undefined);
    return SIGNED_OUT;
  }

  let connection: SqlConnection;
  let diverId: string | null;
  let stored: SessionMe | null;
  try {
    diverId = await readDiverId();
    // The diver id is written before the token: a token alone belongs to nobody known.
    if (diverId === null) return await endLocally(token);
    connection = await openDiverDatabase(diverId);
    stored = await readStoredProfile(connection, isSessionMe);
  } catch (error) {
    return isLostLocalData(error)
      ? await endLocally(token)
      : { status: 'unavailable', reason: 'storage' };
  }
  if (stored?.diver.id === diverId) return { status: 'signed-in', me: stored, connection };

  const checked = await checkWithToken(token, { connection, diverId, onUnauthenticated });
  switch (checked.status) {
    case 'verified':
      return { status: 'signed-in', me: checked.me, connection };
    case 'session-ended':
      return checked;
    case 'other-diver':
      return await endLocally(token);
    case 'throttled':
    case 'unreachable':
      return { status: 'unavailable', reason: 'network' };
  }
}

export type CheckedSession =
  /** The API recognizes the session; the stored profile is up to date. */
  | { status: 'verified'; me: SessionMe }
  /** `401`, or no token any more: `onUnauthenticated` was called and ends the session. */
  | { status: 'session-ended' }
  /** The token is not the stored diver's: nothing may be pulled with it, the session must end. */
  | { status: 'other-diver' }
  /** `429`: ask again after `retryAfterS` seconds, when the answer gave them. */
  | { status: 'throttled'; retryAfterS: number | undefined }
  /** No usable answer: nothing is known, the session goes on. */
  | { status: 'unreachable' };

export interface SessionToCheck {
  connection: SqlConnection;
  /** The diver whose database is open. */
  diverId: string;
  onUnauthenticated: () => void;
  /**
   * Changes each time the diver changes their profile: an answer asked before that is out of date,
   * and asked again.
   */
  profileVersion?: () => number;
}

async function checkWithToken(token: string, session: SessionToCheck): Promise<CheckedSession> {
  const { connection, diverId, onUnauthenticated, profileVersion } = session;
  const askedAt = profileVersion?.();
  let me: SessionMe;
  try {
    me = await fetchMe(token, onUnauthenticated);
  } catch (error) {
    if (isApiHttpError(error, 401)) return { status: 'session-ended' };
    if (isApiHttpError(error, 429)) return { status: 'throttled', retryAfterS: error.retryAfterS };
    return { status: 'unreachable' };
  }
  if (me.diver.id !== diverId) return { status: 'other-diver' };
  if (profileVersion?.() !== askedAt) return checkWithToken(token, session);
  await storeProfile(connection, me);
  return { status: 'verified', me };
}

/**
 * Asks the API who the stored token belongs to, and refreshes the stored profile.
 * @throws SecureStoreError, MalformedSecureValueError when the token cannot be read.
 */
export async function checkSession(session: SessionToCheck): Promise<CheckedSession> {
  const token = await readToken();
  if (token === null) {
    // Lost while the app runs (an invalidated Android Keystore reads as empty): the session is over.
    session.onUnauthenticated();
    return { status: 'session-ended' };
  }
  return await checkWithToken(token, session);
}

/**
 * Agrees to the policy `policyVersion`. The caller keeps the profile it resolves to
 * (`storeProfile`); `null` when the session was over (`onUnauthenticated` called).
 * @throws ApiError, ApiConfigurationError, SecureStoreError, MalformedSecureValueError: the consent
 * may still have been recorded, when the answer was lost; the next check tells.
 */
export async function requestConsent(
  policyVersion: HealthPolicyVersion,
  onUnauthenticated: () => void,
): Promise<SessionMe | null> {
  const token = await readToken();
  if (token === null) {
    onUnauthenticated();
    return null;
  }
  try {
    return await postConsent(token, policyVersion, onUnauthenticated);
  } catch (error) {
    if (isApiHttpError(error, 401)) return null;
    throw error;
  }
}

/** Keeps the profile for the next launch; a failure leaves the previous one, replaced at the next check. */
export async function storeProfile(connection: SqlConnection, me: SessionMe): Promise<void> {
  await writeStoredProfile(connection, toStoredProfile(me)).catch(() => undefined);
}

/**
 * Signs out: the API is told when it can be (short timeout; a network failure or a 401 is ignored),
 * then everything of the diver is purged from the device. A token that cannot be read stops here,
 * nothing purged (it could not be revoked); a malformed one has nothing to revoke and is purged.
 * `isRevoked`: the API has already ended the session, it is not told again. The purge must then be
 * whole: the sign-in screen is about to say so.
 * @throws SignOutError when the token may still be on the device (see `purgeSession`);
 * DatabasePurgeError, SecureStoreError when `isRevoked`.
 */
export async function signOutDiver(isRevoked = false): Promise<void> {
  if (isRevoked) return purgeLocalData();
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

/**
 * Ends every session of the account on the API, first and for sure: nothing is purged here. Resolves
 * to `false` when this session was already over (`401`, `onUnauthenticated` called): nothing is known
 * of the others.
 * @throws ApiError, ApiConfigurationError, SecureStoreError, MalformedSecureValueError: the sessions
 * may all still be open.
 */
export async function revokeEverySession(onUnauthenticated: () => void): Promise<boolean> {
  const token = await readToken();
  if (token === null) {
    onUnauthenticated();
    return false;
  }
  try {
    await logoutEverywhere(token, onUnauthenticated);
    return true;
  } catch (error) {
    if (isApiHttpError(error, 401)) return false;
    throw error;
  }
}

/**
 * Asks the API to delete the account; nothing is purged here. Resolves to `false` when the session was
 * over already, which says nothing of the account.
 * @throws AuthError (wrong password, too many attempts), ApiError, ApiConfigurationError,
 * SecureStoreError, MalformedSecureValueError. See `deletionTrace` for what is known of the account.
 */
export async function requestAccountDeletion(password: string): Promise<boolean> {
  const token = await readToken();
  if (token === null) return false;
  try {
    await deleteAccount(token, password);
    return true;
  } catch (error) {
    if (isAuthFailure(error, 'unauthenticated')) return false;
    throw error;
  }
}

/**
 * What a failed `requestAccountDeletion` says of the account:
 * - `refused`: the API answered this session, the account is there;
 * - `unconfirmed`: the request left and its answer never came, the account may be gone;
 * - `failed`: no connection or an error of the API; the account is there, unless the connection was cut
 *   right after the deletion;
 * - `not-sent`: nothing new.
 */
export type DeletionTrace = 'refused' | 'unconfirmed' | 'failed' | 'not-sent';

/** A proxy that lost the API while it worked. */
const LOST_ANSWER = [502, 504];

export function deletionTrace(error: unknown): DeletionTrace {
  if (error instanceof AuthError) return 'refused';
  if (!(error instanceof ApiError)) return 'not-sent';
  switch (error.kind) {
    case 'network':
      return 'failed';
    case 'timeout':
    case 'invalid-response':
      return 'unconfirmed';
    case 'http':
      if (error.status === undefined || error.status < 500) return 'refused';
      return LOST_ANSWER.includes(error.status) ? 'unconfirmed' : 'failed';
  }
}
