import {
  keepServerVersion,
  reapplyConflictDraft,
  type ConflictOutcome,
  type SeenVersions,
} from '@e-deep/client/sync';
import { useRef } from 'react';
import { AccessibilityInfo, Alert } from 'react-native';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { useSync } from '@/features/sync/SyncProvider';
import { ConnectionClosingError } from '@/shared/lib/db/transaction';

/**
 * The choice of screen 62, written on the device then sent. `onChosen` runs once it is written, before
 * the log is read again; not when the versions seen are no longer those to choose from: the sheet
 * then shows what is.
 */
export function useConflictChoice(
  { localWrites, logbook }: Pick<SignedInSession, 'localWrites' | 'logbook'>,
  onChosen: () => void,
) {
  const { sendLocalWrite } = useSync();
  // Set synchronously: two presses within one render choose once.
  const isChoosing = useRef(false);

  const choose = async (write: () => Promise<ConflictOutcome>, done: string) => {
    if (isChoosing.current) return;
    isChoosing.current = true;
    try {
      const isSettled = (await write()) === 'settled';
      if (isSettled) onChosen();
      AccessibilityInfo.announceForAccessibility(
        isSettled ? done : 'Les versions ont changé, rien n’a été fait',
      );
      await sendLocalWrite();
    } catch (error) {
      // The session has ended: its screens are leaving.
      if (error instanceof ConnectionClosingError) return;
      Alert.alert('Ton choix n’a pas abouti', 'Les deux versions sont toujours là. Réessaie.');
    } finally {
      isChoosing.current = false;
    }
  };

  const reapply = (id: string, seen: SeenVersions) =>
    void choose(
      async () => {
        const levels = await logbook.readLevels();
        return reapplyConflictDraft(localWrites, id, seen, {
          levelIdOf: (code) => levels.find((level) => level.code === code)?.id ?? null,
          levelCodeOf: (levelId) => levels.find((level) => level.id === levelId)?.code ?? null,
        });
      },
      seen.isDeletion ? 'Plongée supprimée' : 'Ta version est réappliquée',
    );
  const keep = (id: string, seen: SeenVersions) =>
    void choose(() => keepServerVersion(localWrites, id, seen), 'Version du serveur gardée');

  return { reapply, keep };
}
