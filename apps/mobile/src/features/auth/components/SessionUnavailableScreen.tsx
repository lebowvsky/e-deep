import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/shared/ui/Button';
import { textVariant, theme } from '@/theme/theme';

import { useSignOut } from '../hooks/useSignOut';
import type { UnavailableReason } from '../session/sessionService';
import { AlertBanner } from './AlertBanner';

interface SessionUnavailableScreenProps {
  reason: UnavailableReason;
  onRetry: () => void;
  onSignOut: () => Promise<void>;
}

const TEXT = {
  network: {
    title: 'Connexion impossible',
    body: 'Ton compte n’a pas pu être chargé. Vérifie ta connexion et réessaie.',
  },
  storage: {
    title: 'Données illisibles',
    body: 'Les données de l’app sur cet appareil n’ont pas pu être lues. Réessaie, ou déconnecte-toi pour repartir de zéro.',
  },
  'sign-out': {
    title: 'Déconnexion inachevée',
    body: 'La déconnexion n’a pas abouti. Réessaie.',
  },
} as const satisfies Record<UnavailableReason, { title: string; body: string }>;

/**
 * A session is stored but could not be loaded, or could not be ended. Nothing of the diver is kept
 * outside the encrypted database (D56), so there is nothing to show yet. The API cannot be reached
 * (`network`) or the device storage fails (`storage`, often transient): retry, or sign out. The
 * session had to end but its token may still be there (`sign-out`): retry only, until it is gone.
 */
export function SessionUnavailableScreen({
  reason,
  onRetry,
  onSignOut,
}: SessionUnavailableScreenProps) {
  const signOut = useSignOut(onSignOut);

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title} accessibilityRole="header">
        {TEXT[reason].title}
      </Text>
      <Text style={styles.text}>{TEXT[reason].body}</Text>
      {signOut.failure !== null ? <AlertBanner message={signOut.failure} /> : null}
      <View style={styles.actions}>
        <Button label="Réessayer" onPress={onRetry} disabled={signOut.isSigningOut} />
        {reason !== 'sign-out' ? (
          <Button
            label="Se déconnecter"
            variant="secondary"
            onPress={signOut.signOut}
            busy={signOut.isSigningOut}
          />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: 'center',
    gap: theme.space[4],
    paddingHorizontal: theme.space[6],
    backgroundColor: theme.color.abyss,
  },
  title: {
    ...textVariant('h1'),
    color: theme.color.textHigh,
  },
  text: {
    ...textVariant('bodyLg'),
    color: theme.color.textMed,
  },
  actions: {
    gap: theme.space[3],
  },
});
