import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import type { Sync } from './SyncProvider';

/**
 * The sync the diver asks for (pull to refresh, « Réessayer »), and what the screen readers say of it
 * without moving the focus: its start and its success only when it was asked for, a failure always.
 */
export function useRequestedSync({ isRunning, issue, refresh }: Sync) {
  const [isRequested, setIsRequested] = useState(false);
  const wasRunning = useRef(isRunning);

  useEffect(() => {
    const hasEnded = wasRunning.current && !isRunning;
    wasRunning.current = isRunning;
    if (!hasEnded) return;
    if (issue !== null) AccessibilityInfo.announceForAccessibility('Échec de la synchronisation');
    else if (isRequested) AccessibilityInfo.announceForAccessibility('À jour');
  }, [isRunning, issue, isRequested]);

  const requestSync = () => {
    setIsRequested(true);
    AccessibilityInfo.announceForAccessibility('Synchronisation en cours');
    void refresh().then(() => setIsRequested(false));
  };

  return { isRequested, requestSync };
}
