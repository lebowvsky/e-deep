import {
  createContext,
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { useSession, type SignedInSession } from '@/features/auth/session/SessionProvider';

import { createSyncController, type SyncSnapshot } from './syncController';

export interface Sync extends SyncSnapshot {
  /** Runs a cycle now (pull to refresh, « Réessayer »); settles with it, never rejects. */
  refresh: () => Promise<void>;
}

const SyncContext = createContext<Sync | null>(null);

/**
 * Syncs the log of the signed-in diver: on launch or sign-in, and each time the app comes back from
 * the background. No network detection: a cycle without a network just fails. Under `SignedInGate`:
 * unmounted with the session.
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  // Only rendered under `SignedInGate`; the narrowing is for the types.
  if (session.status !== 'signed-in') return null;
  return <SessionSync session={session}>{children}</SessionSync>;
}

function SessionSync({ session, children }: { session: SignedInSession; children: ReactNode }) {
  const [controller] = useState(() => createSyncController());
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);

  const syncNow = useEffectEvent(() => {
    void controller.run(session, 'automatic');
  });

  useEffect(() => {
    syncNow();
    // `inactive` (control centre, incoming call) is not a departure: only `background` counts.
    let wasInBackground = false;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') wasInBackground = true;
      if (state !== 'active' || !wasInBackground) return;
      wasInBackground = false;
      syncNow();
    });
    return () => {
      subscription.remove();
    };
  }, []);

  const refresh = useCallback(() => controller.run(session, 'manual'), [controller, session]);
  const sync = useMemo<Sync>(() => ({ ...snapshot, refresh }), [snapshot, refresh]);
  return <SyncContext value={sync}>{children}</SyncContext>;
}

/** The sync of the signed-in session; only under `SyncProvider`. */
export function useSync(): Sync {
  const sync = use(SyncContext);
  if (sync === null) throw new Error('useSync must be used under SyncProvider');
  return sync;
}
