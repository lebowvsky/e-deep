import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { textVariant, theme } from '@/theme/theme';

/** Placeholder until the mobile sign-in (M0, phase 6). */
export function LoginScreen() {
  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title} accessibilityRole="header">
        Connexion
      </Text>
      <Text style={styles.text}>La connexion arrive bientôt.</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: 'center',
    gap: theme.space[2],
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
});
