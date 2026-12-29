import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SessionProvider } from '@/features/auth/session/SessionProvider';
import { DeviceGate } from '@/features/startup/components/DeviceGate';
import { StartupEnd } from '@/features/startup/components/StartupEnd';
import { theme } from '@/theme/theme';

// Read by the native bars (header, tabs): without it they follow the light style of the navigation.
const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: theme.color.accent,
    background: theme.color.abyss,
    card: theme.color.surface0,
    text: theme.color.textHigh,
    border: theme.color.lineStrong,
  },
};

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

// The title names each screen in the back button of the screens pushed over it (`/_dev/*`).
// They take the place of each other, one never comes over the other: no slide.
const appOptions = { headerShown: false, title: 'Accueil', animation: 'fade' } as const;
const authOptions = { headerShown: false, title: 'Connexion', animation: 'fade' } as const;
// Folded to '' in release bundles (`__DEV__` is false): the diagnostics leave no text behind.
const devIntlOptions = { title: __DEV__ ? 'Diagnostic Intl' : '' } as const;
const devDbOptions = { title: __DEV__ ? 'Diagnostic base' : '' } as const;

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      {/* D57: no route renders, and no token is read, before the reinstall check, which may clear
          SecureStore. */}
      <DeviceGate>
        <SessionProvider>
          <StartupEnd />
          {/* (app) and (auth) redirect on the session; /_dev/* stay reachable whatever it is. */}
          <ThemeProvider value={navigationTheme}>
            <Stack screenOptions={screenOptions}>
              <Stack.Screen name="(app)" options={appOptions} />
              <Stack.Screen name="(auth)" options={authOptions} />
              <Stack.Screen name="_dev/intl" options={devIntlOptions} />
              <Stack.Screen name="_dev/db" options={devDbOptions} />
            </Stack>
          </ThemeProvider>
        </SessionProvider>
      </DeviceGate>
    </SafeAreaProvider>
  );
}
