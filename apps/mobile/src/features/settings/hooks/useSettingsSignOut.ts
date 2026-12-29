import { useRef, useState } from 'react';

import { confirmSignOut } from '@/features/auth/dataLossAlerts';
import { useSignOut } from '@/features/auth/hooks/useSignOut';
import { useSession, type SignedInSession } from '@/features/auth/session/SessionProvider';
import { useSync } from '@/features/sync/SyncProvider';
import { announce } from '@/shared/lib/announce';
import { ConnectionClosingError } from '@/shared/lib/db/transaction';

export const SYNC_INCOMPLETE =
  'Tout n’a pas pu être synchronisé. Réessaie, ou déconnecte-toi quand même.';
export const LOST_CHANGE_UNREAD =
  'Une modification n’a pas pu être appliquée : lis l’avis en haut du Carnet, ou déconnecte-toi quand même.';

/** Only changes lost with their dives are left: syncing again would never get rid of them. */
const isAllSent = (session: SignedInSession): Promise<boolean> =>
  session.logbook.countChanges().then(
    ({ waiting, blocked }) => waiting + blocked === 0,
    () => false,
  );

/**
 * « Se déconnecter » of the settings (screen 72): asks first, with what would be lost. « Synchroniser
 * d’abord » signs out once nothing is left to send, and stays signed in otherwise.
 */
export function useSettingsSignOut() {
  const session = useSession();
  const { refresh, issue } = useSync();
  // Paused until something is done outside the app: nothing can be sent before signing out.
  const isSyncPaused = issue === 'finish-on-web' || issue === 'client-outdated';
  const { isSigningOut, failure, signOut } = useSignOut(session.signOut);
  const [isPreparing, setIsPreparing] = useState(false);
  const [syncFailure, setSyncFailure] = useState<string | null>(null);
  // Set synchronously: two presses within one render must not open two alerts.
  const isPreparingRef = useRef(false);

  /** `null`: they could not be counted. */
  const countUnsynced = async (): Promise<number | null | 'session-ended'> => {
    if (session.status !== 'signed-in') return 'session-ended';
    try {
      return await session.countUnsynced();
    } catch (error) {
      return error instanceof ConnectionClosingError ? 'session-ended' : null;
    }
  };

  const prepare = async (work: () => Promise<void>) => {
    if (isPreparingRef.current) return;
    isPreparingRef.current = true;
    setIsPreparing(true);
    setSyncFailure(null);
    await work();
    isPreparingRef.current = false;
    setIsPreparing(false);
  };

  const syncThenSignOut = () =>
    prepare(async () => {
      await refresh();
      const count = await countUnsynced();
      // The sign-in screen takes over, and says the data is kept.
      if (count === 'session-ended') return;
      if (count === 0) return signOut();
      const isOnlyToRead =
        count !== null && session.status === 'signed-in' && (await isAllSent(session));
      const message = isOnlyToRead ? LOST_CHANGE_UNREAD : SYNC_INCOMPLETE;
      setSyncFailure(message);
      announce(message);
    });

  const ask = () =>
    prepare(async () => {
      const count = await countUnsynced();
      if (count === 'session-ended') return;
      confirmSignOut(count, {
        onSync: isSyncPaused ? null : () => void syncThenSignOut(),
        onSignOut: signOut,
      });
    });

  return {
    isBusy: isPreparing || isSigningOut,
    failure: failure ?? syncFailure,
    askSignOut: () => void ask(),
  };
}
