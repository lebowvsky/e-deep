import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/shared/ui/Button';
import { textVariant, theme } from '@/theme/theme';

interface SessionUnavailableScreenProps {
  onRetry: () => void;
  onSignOut: () => Promise<void>;
}

/**
 * A session is stored but the account could not be loaded (no network, API down). Nothing of the
 * diver is kept outside the encrypted database (D56), so there is nothing to show yet: retry, or
 * sign out.
 */
export function SessionUnavailableScreen({ onRetry, onSignOut }: SessionUnavailableScreenProps) {
  const [isSigningOut, setIsSigningOut] = useState(false);

  const signOut = () => {
    setIsSigningOut(true);
    void onSignOut();
  };

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title} accessibilityRole="header">
        Connexion impossible
      </Text>
      <Text style={styles.text}>
        Ton compte n’a pas pu être chargé. Vérifie ta connexion et réessaie.
      </Text>
      <View style={styles.actions}>
        <Button label="Réessayer" onPress={onRetry} disabled={isSigningOut} />
        <Button label="Se déconnecter" variant="secondary" onPress={signOut} busy={isSigningOut} />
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
