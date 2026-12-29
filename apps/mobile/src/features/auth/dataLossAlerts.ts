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

/** The two ways out of the session (screens 72 and 73). */
export type SignOutScope = 'here' | 'everywhere';

const SIGN_OUT_TEXTS = {
  here: {
    title: 'Se déconnecter ?',
    message: 'Les données de cet appareil seront effacées.',
    kept: ' Ton carnet reste sur ton compte.',
    action: 'Se déconnecter',
  },
  everywhere: {
    title: 'Déconnecter tous les appareils ?',
    message:
      'Toutes tes sessions seront fermées, ici, sur tes autres appareils et sur le web. Les données de cet appareil seront effacées.',
    kept: '',
    action: 'Tout déconnecter',
  },
} as const;

/**
 * Screens 72 and 73. `onSync`: « Synchroniser d’abord », offered when something would be lost; `null` while the
 * sync cannot run.
 */
export function confirmSignOut(
  scope: SignOutScope,
  count: UnsyncedCount,
  { onSync, onSignOut }: { onSync: (() => void) | null; onSignOut: () => void },
): void {
  const { title, message, kept, action } = SIGN_OUT_TEXTS[scope];
  const loss = lossOf(count);
  if (loss === null) {
    Alert.alert(
      title,
      `${message}${kept}`,
      [CANCEL, { text: action, style: 'destructive', onPress: onSignOut }],
      { cancelable: true },
    );
    return;
  }
  const signOut: AlertButton = {
    text: `${action} quand même`,
    style: 'destructive',
    onPress: onSignOut,
  };
  let buttons = [CANCEL, signOut];
  if (onSync !== null) {
    const sync: AlertButton = { text: 'Synchroniser d’abord', isPreferred: true, onPress: onSync };
    // Android gives the buttons their role by position: neutral, negative, positive.
    buttons = Platform.OS === 'android' ? [signOut, CANCEL, sync] : [sync, signOut, CANCEL];
  }
  Alert.alert(title, `${message}\n\n${loss}`, buttons, { cancelable: true });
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
