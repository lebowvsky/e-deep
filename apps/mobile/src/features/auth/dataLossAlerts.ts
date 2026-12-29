// The system alerts before data leaves the device (screens 53, 72 and 75): only their content is
// ours. Each says how many local changes would be lost; `null`: they could not be counted.
import { Alert, Platform, type AlertButton } from 'react-native';

type UnsyncedCount = number | null;

/** What would be lost; `null` when nothing is. */
function lossOf(count: UnsyncedCount): string | null {
  if (count === 0) return null;
  if (count === null) return 'Les modifications non synchronisées seront perdues.';
  return count === 1
    ? '1 modification non synchronisée sera perdue.'
    : `${count} modifications non synchronisées seront perdues.`;
}

const CANCEL: AlertButton = { text: 'Annuler', style: 'cancel' };

/**
 * Screen 72. `onSync`: « Synchroniser d’abord », offered when something would be lost; `null` while the
 * sync cannot run.
 */
export function confirmSignOut(
  count: UnsyncedCount,
  { onSync, onSignOut }: { onSync: (() => void) | null; onSignOut: () => void },
): void {
  const loss = lossOf(count);
  if (loss === null) {
    Alert.alert(
      'Se déconnecter ?',
      'Les données de cet appareil seront effacées. Ton carnet reste sur ton compte.',
      [CANCEL, { text: 'Se déconnecter', style: 'destructive', onPress: onSignOut }],
      { cancelable: true },
    );
    return;
  }
  const signOut: AlertButton = {
    text: 'Se déconnecter quand même',
    style: 'destructive',
    onPress: onSignOut,
  };
  let buttons = [CANCEL, signOut];
  if (onSync !== null) {
    const sync: AlertButton = { text: 'Synchroniser d’abord', isPreferred: true, onPress: onSync };
    // Android gives the buttons their role by position: neutral, negative, positive.
    buttons = Platform.OS === 'android' ? [signOut, CANCEL, sync] : [sync, signOut, CANCEL];
  }
  Alert.alert(
    'Se déconnecter ?',
    `Les données de cet appareil seront effacées.\n\n${loss}`,
    buttons,
    { cancelable: true },
  );
}

/** Screen 75. */
export function confirmErase(count: UnsyncedCount, onErase: () => void): void {
  const loss = lossOf(count);
  Alert.alert(
    'Effacer les données de cet appareil ?',
    loss === null
      ? 'Ton compte et ton carnet restent intacts sur E-Deep. Tout ce qui est sur cet appareil sera effacé.'
      : `Ton compte reste intact sur E-Deep. Tout ce qui est sur cet appareil sera effacé.\n\n${loss}`,
    [
      CANCEL,
      {
        text: loss === null ? 'Effacer' : 'Effacer quand même',
        style: 'destructive',
        onPress: onErase,
      },
    ],
    { cancelable: true },
  );
}

/** Screen 53: resolves to whether the previous account's data may be deleted. It is never named. */
export function confirmDiverChange(count: UnsyncedCount): Promise<boolean> {
  const loss = lossOf(count);
  const message =
    'Un autre compte a été utilisé sur cet appareil. Ses données locales doivent être effacées pour continuer.';
  return new Promise((resolve) => {
    Alert.alert(
      'Effacer les données de l’ancien compte ?',
      loss === null
        ? `${message} Son carnet reste sur son compte.`
        : `${message} Ce qui est déjà synchronisé reste sur son compte.\n\n${loss}`,
      [
        { ...CANCEL, onPress: () => resolve(false) },
        { text: 'Effacer et continuer', style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
