import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { needsWebOnboarding } from '@/features/auth/api/sessionMe';
import { AlertBanner } from '@/features/auth/components/AlertBanner';
import { useSignOut } from '@/features/auth/hooks/useSignOut';
import { useSession } from '@/features/auth/session/SessionProvider';
import { Button } from '@/shared/ui/Button';
import { textVariant, theme } from '@/theme/theme';

/**
 * Placeholder of the signed-in app (M0): the first name and the sign-out, no health data. Onboarding
 * and consent are not done in the app yet: an incomplete profile is sent to the web.
 */
export function HomeScreen() {
  const session = useSession();
  const signOut = useSignOut(session.signOut);
  // Only rendered under `SignedInGate`; the narrowing is for the types.
  if (session.status !== 'signed-in') return null;
  const { me } = session;

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title} accessibilityRole="header">
        {`Bonjour ${me.diver.firstName}`}
      </Text>
      {needsWebOnboarding(me) ? (
        <Text style={styles.text}>
          Termine ton inscription sur edeep-diving.com, puis reviens ici.
        </Text>
      ) : null}
      {signOut.failure !== null ? <AlertBanner message={signOut.failure} /> : null}
      <Button
        label="Se déconnecter"
        variant="secondary"
        onPress={signOut.signOut}
        busy={signOut.isSigningOut}
      />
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
});
