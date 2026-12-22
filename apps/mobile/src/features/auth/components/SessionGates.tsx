import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';

import { theme } from '@/theme/theme';

import { useSession } from '../session/SessionProvider';
import { SessionUnavailableScreen } from './SessionUnavailableScreen';

/** The screens of a signed-in diver: the sign-in otherwise, a blank screen while it is not known. */
export function SignedInGate({ children }: { children: ReactNode }) {
  const session = useSession();
  switch (session.status) {
    case 'signed-in':
      return children;
    case 'signed-out':
      return <Redirect href="/login" />;
    case 'loading':
      return <View style={styles.blank} />;
    case 'unavailable':
      return (
        <SessionUnavailableScreen
          reason={session.reason}
          onRetry={session.retry}
          onSignOut={session.signOut}
        />
      );
  }
}

/** The sign-in screens: shown signed out only, the app (`/`) takes every other state. */
export function SignedOutGate({ children }: { children: ReactNode }) {
  const { status } = useSession();
  if (status === 'signed-out') return children;
  if (status === 'loading') return <View style={styles.blank} />;
  return <Redirect href="/" />;
}

const styles = StyleSheet.create({
  blank: {
    flex: 1,
    backgroundColor: theme.color.abyss,
  },
});
