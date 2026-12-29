import { useIsFocused } from 'expo-router';
import { useEffect, useRef, type ComponentRef } from 'react';
import { AccessibilityInfo, type Text } from 'react-native';

import type { LocalChanges } from '@/shared/lib/localStore/logbook';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';

import { APP_OUTDATED } from '../syncStatus';

function keptText({ waiting, blocked }: LocalChanges): string {
  const count = waiting + blocked;
  if (count === 0) return 'Ton carnet reste sur l’appareil.';
  return count === 1
    ? 'Ta modification est gardée sur l’appareil.'
    : `Tes ${count} modifications sont gardées sur l’appareil.`;
}

interface UpdateRequiredProps {
  /** Left out while the device has no log yet: nothing is kept. */
  changes?: LocalChanges | undefined;
  /** The log stays readable and can be written; left out while there is none. */
  onClose?: () => void;
}

/** Screen 64. No link to the store before the app is published there. */
export function UpdateRequired({ changes, onClose }: UpdateRequiredProps) {
  const message = changes === undefined ? APP_OUTDATED : `${APP_OUTDATED} ${keptText(changes)}`;
  const titleRef = useRef<ComponentRef<typeof Text>>(null);
  // It takes the place of the log: screen readers go to its title, once the tab is the one shown.
  const isFocused = useIsFocused();
  useEffect(() => {
    if (isFocused && titleRef.current) {
      AccessibilityInfo.sendAccessibilityEvent(titleRef.current, 'focus');
    }
  }, [isFocused]);
  return (
    <EmptyState icon="update" title="Mets l’app à jour" titleRef={titleRef} message={message}>
      {onClose === undefined ? undefined : <Button label="J’ai compris" onPress={onClose} />}
    </EmptyState>
  );
}
