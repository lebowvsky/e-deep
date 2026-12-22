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
import { restoreSession, signInDiver, signOutDiver } from './sessionService';

export type SessionState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; me: SessionMe }
  /** A token is stored but the identity could not be loaded: retry or sign out. */
  | { status: 'unavailable' };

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
  const ending = useRef<Promise<void> | null>(null);

  // A 401 on an authenticated call: purge, then back to the sign-in. Several calls refused at once
  // share one purge. A failed purge still signs out: what is left is purged at the next sign-in.
  const endSession = useCallback((): Promise<void> => {
    ending.current ??= purgeLocalData()
      .catch(() => undefined)
      .then(() => {
        ending.current = null;
        setState(SIGNED_OUT);
      });
    return ending.current;
  }, []);

  const onUnauthenticated = useCallback(() => {
    void endSession();
  }, [endSession]);

  useEffect(() => {
    let active = true;
    restoreSession(onUnauthenticated).then(
      async (restored) => {
        if (restored.status === 'session-ended') {
          await endSession();
          return;
        }
        if (active) setState(restored);
      },
      () => {
        if (active) setState({ status: 'unavailable' });
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, endSession, onUnauthenticated]);

  const signIn = useCallback(async (email: string, password: string) => {
    const me = await signInDiver(email, password);
    setState({ status: 'signed-in', me });
  }, []);

  const signOut = useCallback(async () => {
    try {
      await signOutDiver();
    } catch {
      // The purge failed: signed out all the same, the diver asked to leave. A token left behind is
      // refused by the API at the next launch (logged out), which purges again.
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
