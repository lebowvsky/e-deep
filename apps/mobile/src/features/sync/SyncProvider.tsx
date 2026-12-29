import { useQueryClient } from '@tanstack/react-query';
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

import { LOCAL_DATA } from '@/shared/lib/query/queryClient';

import { createSyncController, type SyncSnapshot, type SyncTrigger } from './syncController';

export interface Sync extends SyncSnapshot {
  /** Runs a cycle now (pull to refresh, « Réessayer »); settles once read back, never rejects. */
  refresh: () => Promise<void>;
  /**
   * After a local write: starts sending it, and settles, without waiting for that, once the screens
   * have read the local base again. Never rejects.
   */
  sendLocalWrite: () => Promise<void>;
}

const SyncContext = createContext<Sync | null>(null);

/**
 * Syncs the log of the signed-in diver: on launch or sign-in, and each time the app comes back from
 * the background, and after each local write. No network detection: a cycle without a network just fails. Under `SignedInGate`:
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

  const queryClient = useQueryClient();

  // The screens read the local base again after each cycle, even one cut short: some pages may be in.
  const runCycle = useCallback(
    async (trigger: SyncTrigger) => {
      await controller.run(session, trigger);
      await queryClient.invalidateQueries({ queryKey: [LOCAL_DATA] });
    },
    [controller, queryClient, session],
  );

  const syncNow = useEffectEvent(() => {
    void runCycle('automatic');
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

  const refresh = useCallback(() => runCycle('manual'), [runCycle]);
  const sendLocalWrite = useCallback(async () => {
    const isReadAgain = queryClient.invalidateQueries({ queryKey: [LOCAL_DATA] });
    void runCycle('write');
    await isReadAgain;
  }, [queryClient, runCycle]);
  const sync = useMemo<Sync>(
    () => ({ ...snapshot, refresh, sendLocalWrite }),
    [snapshot, refresh, sendLocalWrite],
  );
  return <SyncContext value={sync}>{children}</SyncContext>;
}

/** The sync of the signed-in session; only under `SyncProvider`. */
export function useSync(): Sync {
  const sync = use(SyncContext);
  if (sync === null) throw new Error('useSync must be used under SyncProvider');
  return sync;
}
