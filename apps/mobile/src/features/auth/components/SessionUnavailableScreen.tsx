import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/shared/ui/Button';
import { textVariant, theme } from '@/theme/theme';

import type { UnavailableReason } from '../session/sessionService';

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
    body: 'Les données de l’app sur cet appareil sont illisibles. Déconnecte-toi pour repartir de zéro.',
  },
} as const satisfies Record<UnavailableReason, { title: string; body: string }>;

/**
 * A session is stored but could not be loaded. Nothing of the diver is kept outside the encrypted
 * database (D56), so there is nothing to show yet. The API cannot be reached (`network`): retry, or
 * sign out. The device storage fails (`storage`): a retry would fail again, only the sign-out (and
 * its purge) is offered.
 */
export function SessionUnavailableScreen({
  reason,
  onRetry,
  onSignOut,
}: SessionUnavailableScreenProps) {
  const [isSigningOut, setIsSigningOut] = useState(false);

  const signOut = () => {
    setIsSigningOut(true);
    void onSignOut();
  };

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title} accessibilityRole="header">
        {TEXT[reason].title}
      </Text>
      <Text style={styles.text}>{TEXT[reason].body}</Text>
      <View style={styles.actions}>
        {reason === 'network' ? (
          <Button label="Réessayer" onPress={onRetry} disabled={isSigningOut} />
        ) : null}
        <Button
          label="Se déconnecter"
          // The only action when the storage fails: the primary one.
          variant={reason === 'network' ? 'secondary' : 'primary'}
          onPress={signOut}
          busy={isSigningOut}
        />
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
