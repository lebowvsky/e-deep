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
import { isClosing } from '@/shared/lib/db/transaction';
import { createDownloadMark, type DownloadMark } from '@/shared/lib/localStore/downloadMark';
import { createLogbook, type Logbook } from '@/shared/lib/localStore/logbook';
import { createSqliteLocalStore } from '@/shared/lib/localStore/sqliteLocalStore';

import type { SessionMe } from '../api/sessionMe';
import {
  checkSession,
  purgeSession,
  restoreSession,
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
  /** The dives of that database, as the screens read them. */
  logbook: Logbook;
  /** Whether this device once held the whole log. */
  downloadMark: DownloadMark;
  /**
   * Asks the API whose session this is, before any sync: refreshes `me`, or ends the session when
   * the token is not this diver's.
   * @throws SecureStoreError, MalformedSecureValueError when the token cannot be read.
   */
  check: () => Promise<CheckedSession>;
  /**
   * To pass as `onUnauthenticated` to every authenticated call of this session: a 401 purges
   * and returns to the sign-in. Bound to this session: a 401 arriving after it has ended (a
   * late answer) changes nothing.
   */
  onUnauthenticated: () => void;
}

export type SessionState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | ({ status: 'signed-in' } & SignedInSession)
  /**
   * A token is stored but the session could not be loaded (`network`, `storage`: retry or sign out),
   * or could not be ended (`sign-out`: retry).
   */
  | { status: 'unavailable'; reason: UnavailableReason };

export interface SessionActions {
  /** @throws what `signInDiver` throws; the state only changes on success. */
  signIn: (email: string, password: string) => Promise<void>;
  /**
   * Ends signed out, even when the API failed, once the token is verifiably gone.
   * @throws SignOutError when it may still be on the device: the state does not change.
   */
  signOut: () => Promise<void>;
  /** Loads the session again after `unavailable` (a 401 or unusable data then purge again). */
  retry: () => void;
}

export type Session = SessionState & SessionActions;

const SessionContext = createContext<Session | null>(null);

const SIGNED_OUT: SessionState = { status: 'signed-out' };

/**
 * The session of the app, read once the device is prepared (it sits under `DeviceGate`). Nothing of
 * the diver is kept in memory beyond what the screens show.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // Increased each time a session starts or ends: a 401 handler only acts for its own session.
  const generation = useRef(0);
  const openConnection = useRef<SqlConnection | null>(null);
  // The end of a session in progress, which a sign-out joins: a second one would settle later, and
  // could purge the next session.
  const ending = useRef<Promise<void> | null>(null);

  // A 401 on an authenticated call: purge, then back to the sign-in. `purgeLocalData` is shared by
  // concurrent callers. Signed out only once the token is verifiably gone; otherwise a blocking
  // screen, whose retry ends it again.
  // `end`: how the device is purged; a session the API has not ended is also revoked.
  const endSession = useCallback((end: () => Promise<void> = purgeSession): Promise<void> => {
    generation.current += 1;
    const run = end().then(
      () => setState(SIGNED_OUT),
      () => setState({ status: 'unavailable', reason: 'sign-out' }),
    );
    const settled = run.finally(() => {
      if (ending.current === settled) ending.current = null;
    });
    ending.current = settled;
    return settled;
  }, []);

  // A handler for the session starting now; the 401s that follow the first one find it ended.
  const bindSession = useCallback((): (() => void) => {
    generation.current += 1;
    const own = generation.current;
    return () => {
      if (generation.current === own) void endSession();
    };
  }, [endSession]);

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
        if (checked.status === 'other-diver') await endSession(signOutDiver);
        return checked;
      };
      return {
        status: 'signed-in',
        me,
        store: createSqliteLocalStore(connection),
        logbook: createLogbook(connection),
        downloadMark: createDownloadMark(connection),
        check,
        onUnauthenticated,
      };
    },
    [endSession],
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

  const signIn = useCallback(
    async (email: string, password: string) => {
      const opened = await signInDiver(email, password);
      setState(signedInState(opened, bindSession()));
    },
    [bindSession, signedInState],
  );

  const signOut = useCallback(async () => {
    if (ending.current !== null) return ending.current;
    // The session ends now: a 401 of one of its calls arriving meanwhile starts no second purge.
    const own = generation.current;
    const next = own + 1;
    generation.current = next;
    try {
      await signOutDiver();
    } catch (error) {
      if (openConnection.current !== null && isClosing(openConnection.current)) {
        // Purged halfway: the database is closed, there is no session to go back to.
        setState({ status: 'unavailable', reason: 'sign-out' });
      } else if (generation.current === next) {
        // The token may still be on the device: the session goes on, its handlers with it.
        generation.current = own;
      }
      throw error;
    }
    setState(SIGNED_OUT);
  }, []);

  // A session that had to end is ended again, never loaded: its stored profile would show the log.
  const mustEnd = state.status === 'unavailable' && state.reason === 'sign-out';
  const retry = useCallback(() => {
    setState({ status: 'loading' });
    if (mustEnd) void endSession(signOutDiver);
    else setAttempt((previous) => previous + 1);
  }, [mustEnd, endSession]);

  const session = useMemo<Session>(
    () => ({ ...state, signIn, signOut, retry }),
    [state, signIn, signOut, retry],
  );
  return <SessionContext value={session}>{children}</SessionContext>;
}

/** The session; only under `SessionProvider`. */
export function useSession(): Session {
  const session = use(SessionContext);
  if (session === null) throw new Error('useSession must be used under SessionProvider');
  return session;
}
