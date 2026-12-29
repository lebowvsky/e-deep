import { abandonDiveLocally } from '@e-deep/client/sync';
import { useRef } from 'react';
import { AccessibilityInfo, Alert } from 'react-native';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { useSync } from '@/features/sync/SyncProvider';
import { ConnectionClosingError } from '@/shared/lib/db/transaction';
import { editDraftKey } from '@/shared/lib/localStore/formDrafts';

/** « Abandonner cette modification » (screen 23): asks, then puts the server's version back. */
export function useAbandonChange(
  { localWrites, drafts }: Pick<SignedInSession, 'localWrites' | 'drafts'>,
  /** Its button is gone: moves the focus of the screen readers, before anything is said. */
  onAbandoned: () => void,
) {
  const { sendLocalWrite } = useSync();
  // Set synchronously: two presses within one render abandon once.
  const isAbandoning = useRef(false);

  const abandon = async (id: string) => {
    if (isAbandoning.current) return;
    isAbandoning.current = true;
    try {
      const outcome = await abandonDiveLocally(localWrites, id);
      // Built on the version given up; one that stays is only resumed, never sent by itself.
      await drafts.clear(editDraftKey(id)).catch(() => undefined);
      // Reads the log again, then syncs: the server's version may have to be asked for.
      await sendLocalWrite();
      onAbandoned();
      if (outcome === 'awaiting-sync') {
        // The refused values are still on screen, and no longer marked.
        Alert.alert(
          'Modification abandonnée',
          'La version du serveur reviendra à la prochaine synchronisation.',
        );
      } else {
        AccessibilityInfo.announceForAccessibilityWithOptions('Modification abandonnée', {
          queue: true,
        });
      }
    } catch (error) {
      // The session has ended: its screens are leaving.
      if (error instanceof ConnectionClosingError) return;
      Alert.alert('L’abandon n’a pas abouti', 'Ta modification est toujours là. Réessaie.');
    } finally {
      isAbandoning.current = false;
    }
  };

  return (id: string) =>
    Alert.alert(
      'Abandonner cette modification ?',
      'La version du serveur remplacera la tienne.',
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Abandonner', style: 'destructive', onPress: () => void abandon(id) },
      ],
      { cancelable: true },
    );
}
