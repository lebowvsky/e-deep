import { useRef, useState } from 'react';

import { accountStepOf } from '@/features/auth/api/sessionMe';
import { confirmSignOut, type SignOutScope } from '@/features/auth/dataLossAlerts';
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

export const SIGN_OUT_EVERYWHERE_FAILED =
  'La déconnexion de tes appareils n’a pas abouti. Vérifie ta connexion, puis réessaie.';

/**
 * « Se déconnecter » and « Déconnecter tous les appareils » (screens 72 and 73): ask first, with what would be lost. « Synchroniser
 * d’abord » signs out once nothing is left to send, and stays signed in otherwise.
 */
export function useSettingsSignOut() {
  const session = useSession();
  const { refresh, issue } = useSync();
  // Paused until the diver does something else: nothing can be sent before signing out.
  const isSyncPaused =
    issue === 'client-outdated' ||
    (session.status === 'signed-in' && accountStepOf(session.me) !== null);
  const here = useSignOut(session.signOut);
  const everywhere = useSignOut(session.signOutEverywhere, SIGN_OUT_EVERYWHERE_FAILED);
  const signOuts = { here, everywhere };
  /** What is being prepared: its button is the busy one. */
  const [preparing, setPreparing] = useState<SignOutScope | null>(null);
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

  const prepare = async (scope: SignOutScope, work: () => Promise<void>) => {
    if (isPreparingRef.current) return;
    isPreparingRef.current = true;
    setPreparing(scope);
    here.forgetFailure();
    everywhere.forgetFailure();
    setSyncFailure(null);
    await work();
    isPreparingRef.current = false;
    setPreparing(null);
  };

  const syncThenSignOut = (scope: SignOutScope) =>
    prepare(scope, async () => {
      await refresh();
      const count = await countUnsynced();
      // The sign-in screen takes over, and says the data is kept.
      if (count === 'session-ended') return;
      if (count === 0) return signOuts[scope].signOut();
      const isOnlyToRead =
        count !== null && session.status === 'signed-in' && (await isAllSent(session));
      const message = isOnlyToRead ? LOST_CHANGE_UNREAD : SYNC_INCOMPLETE;
      setSyncFailure(message);
      announce(message);
    });

  const ask = (scope: SignOutScope) =>
    prepare(scope, async () => {
      const count = await countUnsynced();
      if (count === 'session-ended') return;
      confirmSignOut(scope, count, {
        onSync: isSyncPaused ? null : () => void syncThenSignOut(scope),
        onSignOut: signOuts[scope].signOut,
      });
    });

  const busy: SignOutScope | null =
    preparing ?? (here.isSigningOut ? 'here' : everywhere.isSigningOut ? 'everywhere' : null);
  return {
    /** Neither can be pressed while one runs. */
    busy,
    failure: busy === null ? (here.failure ?? everywhere.failure ?? syncFailure) : null,
    askSignOut: (scope: SignOutScope) => void ask(scope),
  };
}
