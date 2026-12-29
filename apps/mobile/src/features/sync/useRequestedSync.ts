import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import type { LocalChanges } from '@/shared/lib/localStore/logbook';

import type { Sync } from './SyncProvider';
import { spokenChanges } from './syncStatus';

/**
 * The sync the diver asks for (pull to refresh, « Réessayer »), and what the screen readers say of it
 * without moving the focus: its start and its outcome only when it was asked for, a failure always.
 * `countChanges`: what the sync has left to send, « À jour » only when that is nothing.
 * `isFailureShown`: another screen says it.
 */
export function useRequestedSync(
  { isRunning, issue, refresh }: Sync,
  countChanges: () => Promise<LocalChanges>,
  isFailureShown: boolean,
) {
  const [isRequested, setIsRequested] = useState(false);
  const wasRunning = useRef(isRunning);

  useEffect(() => {
    const hasEnded = wasRunning.current && !isRunning;
    wasRunning.current = isRunning;
    if (!hasEnded) return;
    if (issue !== null) {
      if (!isFailureShown) {
        AccessibilityInfo.announceForAccessibility('Échec de la synchronisation');
      }
    } else if (isRequested) {
      countChanges().then(
        // « Réessayer » goes at the same time: after where the focus lands.
        (changes) =>
          AccessibilityInfo.announceForAccessibilityWithOptions(spokenChanges(changes), {
            queue: true,
          }),
        // Unreadable: the screen says so by itself.
        () => undefined,
      );
    }
  }, [isRunning, issue, isRequested, countChanges, isFailureShown]);

  const requestSync = () => {
    setIsRequested(true);
    AccessibilityInfo.announceForAccessibility('Synchronisation en cours');
    void refresh().then(() => setIsRequested(false));
  };

  return { isRequested, requestSync };
}
