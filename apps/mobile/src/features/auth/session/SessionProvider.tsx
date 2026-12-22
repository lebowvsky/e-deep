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

import { purgeLocalData } from '@/shared/lib/db/purge';

import type { SessionMe } from '../api/sessionMe';
import {
  restoreSession,
  signInDiver,
  signOutDiver,
  type UnavailableReason,
} from './sessionService';

export type SessionState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | {
      status: 'signed-in';
      me: SessionMe;
      /**
       * To pass as `onUnauthenticated` to every authenticated call of this session: a 401 purges
       * and returns to the sign-in. Bound to this session: a 401 arriving after it has ended (a
       * late answer) changes nothing.
       */
      onUnauthenticated: () => void;
    }
  /** A token is stored but the session could not be loaded: retry (network) or sign out. */
  | { status: 'unavailable'; reason: UnavailableReason };

export interface SessionActions {
  /** @throws what `signInDiver` throws; the state only changes on success. */
  signIn: (email: string, password: string) => Promise<void>;
  /** Always ends signed out, even when the API or the purge failed. */
  signOut: () => Promise<void>;
  /** Loads the session again after `unavailable`. */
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

  // A 401 on an authenticated call: purge, then back to the sign-in. `purgeLocalData` is shared by
  // concurrent callers. A failed purge still signs out: the token goes first, what is left is
  // purged at the next sign-in.
  const endSession = useCallback(async (): Promise<void> => {
    generation.current += 1;
    await purgeLocalData().catch(() => undefined);
    setState(SIGNED_OUT);
  }, []);

  // A handler for the session starting now; the 401s that follow the first one find it ended.
  const bindSession = useCallback((): (() => void) => {
    generation.current += 1;
    const own = generation.current;
    return () => {
      if (generation.current === own) void endSession();
    };
  }, [endSession]);

  useEffect(() => {
    let active = true;
    const onUnauthenticated = bindSession();
    restoreSession(onUnauthenticated).then(
      (restored) => {
        // `session-ended`: the 401 has already called `onUnauthenticated`, which ends the session.
        if (!active || restored.status === 'session-ended') return;
        setState(restored.status === 'signed-in' ? { ...restored, onUnauthenticated } : restored);
      },
      () => {
        if (active) setState({ status: 'unavailable', reason: 'storage' });
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, bindSession]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const me = await signInDiver(email, password);
      setState({ status: 'signed-in', me, onUnauthenticated: bindSession() });
    },
    [bindSession],
  );

  const signOut = useCallback(async () => {
    // The session ends now: a 401 of one of its calls arriving meanwhile starts no second purge.
    generation.current += 1;
    try {
      await signOutDiver();
    } catch {
      // The purge failed: signed out all the same, the diver asked to leave. The token is deleted
      // first (`purgeLocalData`), so the next launch is signed out; what is left is purged at the
      // next sign-in.
    }
    setState(SIGNED_OUT);
  }, []);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((previous) => previous + 1);
  }, []);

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
