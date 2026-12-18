import { Stack } from 'expo-router';
import { StatusBar, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { theme } from '@/theme/theme';

const styles = StyleSheet.create({
  header: { backgroundColor: theme.color.surface0 },
  content: { backgroundColor: theme.color.abyss },
});

// Native header on the dark theme (D17); the auth screens hide it.
const screenOptions = {
  headerStyle: styles.header,
  headerTintColor: theme.color.textHigh,
  contentStyle: styles.content,
} as const;

const noHeader = { headerShown: false } as const;
const devIntlOptions = { title: 'Diagnostic Intl' } as const;

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <Stack screenOptions={screenOptions}>
        <Stack.Screen name="index" options={noHeader} />
        <Stack.Screen name="(auth)/login" options={noHeader} />
        <Stack.Screen name="_dev/intl" options={devIntlOptions} />
      </Stack>
    </SafeAreaProvider>
  );
}
