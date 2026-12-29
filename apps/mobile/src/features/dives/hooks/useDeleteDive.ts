import { deleteDiveLocally } from '@e-deep/client/sync';
import { useRouter } from 'expo-router';
import { useRef } from 'react';
import { Alert } from 'react-native';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { useSync } from '@/features/sync/SyncProvider';
import { ConnectionClosingError } from '@/shared/lib/db/transaction';
import { editDraftKey } from '@/shared/lib/localStore/formDrafts';

import { useDiveNotice } from '../DiveNotice';
import { LOG_ROUTES, type LogTab } from '../logRoutes';

interface DeletedDive {
  id: string;
  number: number;
}

interface DeleteDiveOptions {
  tab: LogTab;
  /** The deletion starts: the dive is about to leave the log. */
  onStart: () => void;
  /** It failed: the dive is still there. */
  onFailure: () => void;
}

/** « Supprimer » (screen 39): asks, deletes on the device, goes back to the list of the tab, then sends it. */
export function useDeleteDive(
  { localWrites, drafts }: Pick<SignedInSession, 'localWrites' | 'drafts'>,
  { tab, onStart, onFailure }: DeleteDiveOptions,
) {
  const router = useRouter();
  const { sendLocalWrite } = useSync();
  const { setNotice } = useDiveNotice();
  // Set synchronously: two presses within one render delete once.
  const isDeleting = useRef(false);

  const remove = async ({ id, number }: DeletedDive) => {
    if (isDeleting.current) return;
    isDeleting.current = true;
    onStart();
    try {
      await deleteDiveLocally(localWrites, id);
    } catch (error) {
      isDeleting.current = false;
      onFailure();
      // The session has ended: its screens are leaving.
      if (error instanceof ConnectionClosingError) return;
      Alert.alert('La suppression n’a pas abouti', 'La plongée est toujours là. Réessaie.');
      return;
    }
    // One left behind is deleted at the next opening of a form.
    drafts.clear(editDraftKey(id)).catch(() => undefined);
    router.dismissTo(LOG_ROUTES[tab].home);
    setNotice({ kind: 'deleted', number });
    void sendLocalWrite();
  };

  return (dive: DeletedDive) =>
    Alert.alert(
      `Supprimer la plongée n° ${dive.number} ?`,
      'Seule ta participation est supprimée, pas celle des autres membres de la palanquée.',
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Supprimer', style: 'destructive', onPress: () => void remove(dive) },
      ],
      { cancelable: true },
    );
}
