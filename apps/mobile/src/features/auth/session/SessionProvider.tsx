import type { LocalStore } from '@e-deep/client/sync';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import type { SqlConnection } from '@/shared/lib/db/connection';
import { purgeLocalData } from '@/shared/lib/db/purge';
import { ConnectionClosingError, isClosing } from '@/shared/lib/db/transaction';
import { createDownloadMark, type DownloadMark } from '@/shared/lib/localStore/downloadMark';
import { createFormDrafts, type FormDrafts } from '@/shared/lib/localStore/formDrafts';
import { createLogbook, type Logbook } from '@/shared/lib/localStore/logbook';
import { createSqliteLocalStore } from '@/shared/lib/localStore/sqliteLocalStore';
import { countUnsynced } from '@/shared/lib/localStore/unsynced';

import type { SessionMe } from '../api/sessionMe';
import { lockSession, readLockedDiverId, type SessionLock } from './sessionLock';
import {
  checkSession,
  restoreSession,
  revokeEverySession,
  signInDiver,
  signOutDiver,
  type CheckedSession,
  type OpenSession,
  type UnavailableReason,
} from './sessionService';

/** What the sync and the screens use of a signed-in session. */
export interface SignedInSession {
  /** From the stored profile at launch, refreshed by each `check`. */
  me: SessionMe;
  /** The diver's encrypted database; refuses every transaction once the session is purged. */
  store: LocalStore;
  /**
   * The same database, for what the diver writes: refused as soon as the session starts to end. A
   * sign-out has already told what it loses; a write accepted after that would be lost in silence.
   * @throws ConnectionClosingError then; WritesPausedError while `signOutEverywhere` waits for the API.
   */
  localWrites: LocalStore;
  /** The dives of that database, as the screens read them. */
  logbook: Logbook;
  /** What was typed in the dive form and not saved, in the same database. */
  drafts: FormDrafts;
  /** Whether this device once held the whole log. */
  downloadMark: DownloadMark;
  /**
   * The local changes a sign-out would lose.
   * @throws ConnectionClosingError once the session has ended, or a SQLite error.
   */
  countUnsynced: () => Promise<number>;
  /**
   * Asks the API whose session this is, before any sync: refreshes `me`, or ends the session when
   * the token is not this diver's.
   * @throws SecureStoreError, MalformedSecureValueError when the token cannot be read.
   */
  check: () => Promise<CheckedSession>;
  /**
   * To pass as `onUnauthenticated` to every authenticated call of this session: a 401 hides
   * the data, kept on the device, and returns to the sign-in. Bound to this session: a 401 arriving after it has ended (a
   * late answer) changes nothing.
   */
  onUnauthenticated: () => void;
}

export type SessionState =
  | { status: 'loading' }
  /** `lock`: the last session expired, its data is kept for the diver who signs in again. */
  | {
      status: 'signed-out';
      lock: SessionLock | null;
      /** What the diver has just done, said once on the sign-in screen. */
      done?: 'signed-out-everywhere';
    }
  | ({ status: 'signed-in' } & SignedInSession)
  /**
   * A token is stored but the session could not be loaded (`network`, `storage`: retry or sign out),
   * or could not be ended (`sign-out`: retry).
   */
  | { status: 'unavailable'; reason: UnavailableReason };

export interface SessionActions {
  /**
   * `confirmDiverChange`: asked before the data of an expired session gives way to another diver's.
   * Resolves to `false`, nothing changed, when it is refused.
   * @throws what `signInDiver` throws.
   */
  signIn: (
    email: string,
    password: string,
    confirmDiverChange: () => Promise<boolean>,
  ) => Promise<boolean>;
  /**
   * Ends signed out, even when the API failed, once the token is verifiably gone.
   * @throws SignOutError when it may still be on the device: the state does not change.
   */
  signOut: () => Promise<void>;
  /**
   * Signed in: ends every session of the account, then this one like `signOut`. Nothing changes on
   * the device until the API has answered; a 401 then keeps the data, like any other.
   * Once it has, a purge that fails is `unavailable` (`sign-out`), never the session again.
   * @throws what `revokeEverySession` throws.
   */
  signOutEverywhere: () => Promise<void>;
  /**
   * Signed out: deletes everything the app keeps on the device.
   * @throws what `purgeLocalData` throws, when it may not all be gone; the next launch purges the rest.
   */
  eraseDevice: () => Promise<void>;
  /** Loads the session again after `unavailable` (a 401 or unusable data then purge again). */
  retry: () => void;
}

export type Session = SessionState & SessionActions;

/** A write refused for now: the session may go on, the diver can try again. */
export class WritesPausedError extends Error {
  override readonly name = 'WritesPausedError';
  constructor() {
    super('Local writes wait for the end of the sign-out');
  }
}

const SessionContext = createContext<Session | null>(null);

const SIGNED_OUT = { status: 'signed-out', lock: null } as const satisfies SessionState;
const SIGNED_OUT_EVERYWHERE: SessionState = { ...SIGNED_OUT, done: 'signed-out-everywhere' };

/**
 * The session of the app, read once the device is prepared (it sits under `DeviceGate`). Nothing of
 * the diver is kept in memory beyond what the screens show.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // Increased each time a session starts or ends: a 401 handler only acts for its own session.
  const generation = useRef(0);
  // The session whose writes wait while every session is being ended: they could never be sent.
  const pausedGeneration = useRef<number | null>(null);
  const isSigningIn = useRef(false);
  const openConnection = useRef<SqlConnection | null>(null);
  // The end of a session in progress, which a sign-out joins: a second one would settle later, and
  // could purge the next session.
  const ending = useRef<Promise<SessionState> | null>(null);

  // Ends the current session: `end` gives what is shown next.
  const endWith = useCallback((end: () => Promise<SessionState>): Promise<SessionState> => {
    generation.current += 1;
    const settled = end()
      .then((next) => {
        setState(next);
        return next;
      })
      .finally(() => {
        if (ending.current === settled) ending.current = null;
      });
    ending.current = settled;
    return settled;
  }, []);

  // Data this session must not keep: revoked and purged. Signed out only once the token is verifiably
  // gone; otherwise a blocking screen, whose retry ends it again.
  const purgeAndEnd = useCallback(
    () =>
      endWith(() =>
        signOutDiver().then(
          () => SIGNED_OUT,
          () => ({ status: 'unavailable', reason: 'sign-out' }) as const,
        ),
      ),
    [endWith],
  );

  // A handler for the session starting now; the 401s that follow the first one find it ended.
  const bindSession = useCallback((): (() => void) => {
    generation.current += 1;
    const own = generation.current;
    return () => {
      if (generation.current !== own) return;
      // A 401: the data is hidden and kept, its changes may not be on the server yet.
      void endWith(async () => ({ status: 'signed-out', lock: await lockSession() }));
    };
  }, [endWith]);

  // `onUnauthenticated` was just bound: the current generation is this session's.
  const signedInState = useCallback(
    ({ me, connection }: OpenSession, onUnauthenticated: () => void): SessionState => {
      const own = generation.current;
      openConnection.current = connection;
      const check = async (): Promise<CheckedSession> => {
        const checked = await checkSession({
          connection,
          diverId: me.diver.id,
          onUnauthenticated,
        });
        // A sign-out, or a 401 of another call, ended the session meanwhile.
        if (generation.current !== own) return { status: 'session-ended' };
        if (checked.status === 'verified') {
          setState((previous) =>
            previous.status === 'signed-in' ? { ...previous, me: checked.me } : previous,
          );
        }
        if (checked.status === 'other-diver') await purgeAndEnd();
        return checked;
      };
      const store = createSqliteLocalStore(connection);
      const refuseOnceEnded = () => {
        if (generation.current !== own) throw new ConnectionClosingError();
        if (pausedGeneration.current === own) throw new WritesPausedError();
      };
      return {
        status: 'signed-in',
        me,
        store,
        localWrites: {
          transaction: (work) =>
            store.transaction(async (tx) => {
              refuseOnceEnded();
              const result = await work(tx);
              // Ended while it wrote: rolled back, rather than purged once reported as saved.
              refuseOnceEnded();
              return result;
            }),
        },
        logbook: createLogbook(connection),
        drafts: createFormDrafts(connection),
        downloadMark: createDownloadMark(connection),
        countUnsynced: () =>
          generation.current === own
            ? countUnsynced(connection)
            : Promise.reject(new ConnectionClosingError()),
        check,
        onUnauthenticated,
      };
    },
    [purgeAndEnd],
  );

  useEffect(() => {
    let active = true;
    const onUnauthenticated = bindSession();
    restoreSession(onUnauthenticated).then(
      (restored) => {
        // `session-ended`: the 401 has already called `onUnauthenticated`, which ends the session.
        if (!active || restored.status === 'session-ended') return;
        setState(
          restored.status === 'signed-in' ? signedInState(restored, onUnauthenticated) : restored,
        );
      },
      () => {
        if (active) setState({ status: 'unavailable', reason: 'storage' });
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, bindSession, signedInState]);

  // The notice of an expired session goes with its data; kept when that cannot be told.
  const forgetLostLock = useCallback(async () => {
    const diverId = await readLockedDiverId().catch(() => undefined);
    if (diverId === null) setState(SIGNED_OUT);
  }, []);

  const signIn = useCallback(
    async (email: string, password: string, confirmDiverChange: () => Promise<boolean>) => {
      let opened: OpenSession | null;
      isSigningIn.current = true;
      try {
        opened = await signInDiver(email, password, confirmDiverChange);
      } catch (error) {
        // The failure may have purged the data of an expired session.
        await forgetLostLock();
        throw error;
      } finally {
        isSigningIn.current = false;
      }
      if (opened === null) return false;
      setState(signedInState(opened, bindSession()));
      return true;
    },
    [bindSession, forgetLostLock, signedInState],
  );

  const eraseDevice = useCallback(async () => {
    try {
      await purgeLocalData();
    } catch (error) {
      await forgetLostLock();
      throw error;
    }
    setState(SIGNED_OUT);
  }, [forgetLostLock]);

  // `isRevoked`: the API has already ended the session. `signedOut`: shown then.
  const leave = useCallback(
    async (isRevoked: boolean, signedOut: SessionState) => {
      if (ending.current !== null) {
        const ended = await ending.current;
        if (ended.status !== 'signed-out') return;
        // The session expired meanwhile: its data was kept, the diver asked for the opposite.
        if (ended.lock !== null) await eraseDevice();
        setState(signedOut);
        return;
      }
      // The session ends now: a 401 of one of its calls arriving meanwhile starts no second purge.
      const own = generation.current;
      const next = own + 1;
      generation.current = next;
      try {
        await signOutDiver(isRevoked);
      } catch (error) {
        if (isRevoked) {
          // There is no session to go back to: only the purge is left, which the retry does again.
          setState({ status: 'unavailable', reason: 'sign-out' });
          return;
        }
        if (openConnection.current !== null && isClosing(openConnection.current)) {
          // Purged halfway: the database is closed, there is no session to go back to.
          setState({ status: 'unavailable', reason: 'sign-out' });
        } else if (generation.current === next) {
          // The token may still be on the device: the session goes on, its handlers with it.
          generation.current = own;
        }
        throw error;
      }
      setState(signedOut);
    },
    [eraseDevice],
  );

  const signOut = useCallback(() => leave(false, SIGNED_OUT), [leave]);

  const onUnauthenticated = state.status === 'signed-in' ? state.onUnauthenticated : null;
  const signOutEverywhere = useCallback(async () => {
    if (onUnauthenticated === null) return;
    const own = generation.current;
    pausedGeneration.current = own;
    try {
      if (!(await revokeEverySession(onUnauthenticated))) return;
      // A sync may have found the session over first (one step further), and the diver signed in
      // again since: the answer is not about that new session, nor is its data to erase.
      if (isSigningIn.current || generation.current > own + 1) return;
      await leave(true, SIGNED_OUT_EVERYWHERE);
    } finally {
      if (pausedGeneration.current === own) pausedGeneration.current = null;
    }
  }, [leave, onUnauthenticated]);

  // A session that had to end is ended again, never loaded: its stored profile would show the log.
  const mustEnd = state.status === 'unavailable' && state.reason === 'sign-out';
  const retry = useCallback(() => {
    setState({ status: 'loading' });
    if (mustEnd) void purgeAndEnd();
    else setAttempt((previous) => previous + 1);
  }, [mustEnd, purgeAndEnd]);

  const session = useMemo<Session>(
    () => ({ ...state, signIn, signOut, signOutEverywhere, eraseDevice, retry }),
    [state, signIn, signOut, signOutEverywhere, eraseDevice, retry],
  );
  return <SessionContext value={session}>{children}</SessionContext>;
}

/** The session; only under `SessionProvider`. */
export function useSession(): Session {
  const session = use(SessionContext);
  if (session === null) throw new Error('useSession must be used under SessionProvider');
  return session;
}
