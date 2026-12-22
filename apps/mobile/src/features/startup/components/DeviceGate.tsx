import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/shared/ui/Button';
import { textVariant, theme } from '@/theme/theme';

import { useDeviceReady } from '../useDeviceReady';

/**
 * Renders the app only once the device is prepared (D57): before that, nothing may read SecureStore,
 * which a reinstall check may still clear. A failure stops here, with a retry: the app never runs on
 * secrets left by a previous install, nor with a readable app switcher.
 */
export function DeviceGate({ children }: { children: ReactNode }) {
  const { status, retry } = useDeviceReady();

  if (status === 'ready') return children;
  if (status === 'preparing') return <View style={styles.screen} />;
  return (
    <SafeAreaView style={[styles.screen, styles.failure]}>
      <Text style={styles.title} accessibilityRole="header">
        Démarrage impossible
      </Text>
      <Text style={styles.text}>
        L’app n’a pas pu protéger les données de cet appareil. Réessaie ; si le problème persiste,
        redémarre le téléphone.
      </Text>
      <Button label="Réessayer" onPress={retry} busy={status === 'retrying'} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.color.abyss,
  },
  failure: {
    justifyContent: 'center',
    gap: theme.space[4],
    paddingHorizontal: theme.space[6],
  },
  title: {
    ...textVariant('h1'),
    color: theme.color.textHigh,
  },
  text: {
    ...textVariant('bodyLg'),
    color: theme.color.textMed,
  },
});
