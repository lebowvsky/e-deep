import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { needsWebOnboarding } from '@/features/auth/api/sessionMe';
import { AlertBanner } from '@/features/auth/components/AlertBanner';
import { useSignOut } from '@/features/auth/hooks/useSignOut';
import { useSession } from '@/features/auth/session/SessionProvider';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import { Button } from '@/shared/ui/Button';
import { textVariant, theme } from '@/theme/theme';

/** What the sync is doing, in words: the log and its sync line (screens 10 and 15) replace it. */
function syncText({ isRunning, receivedDives, hasLog, issue }: Sync): string | null {
  if (isRunning && hasLog !== true) {
    return `Téléchargement de ton carnet, ${receivedDives} ${receivedDives > 1 ? 'plongées reçues' : 'plongée reçue'}`;
  }
  if (isRunning) return 'Synchronisation en cours';
  if (issue !== null) return issue === 'finish-on-web' ? null : 'Le téléchargement n’a pas abouti';
  return hasLog === true ? 'Carnet à jour' : null;
}

/**
 * Placeholder of the signed-in app until the log (M1, lot 3): the first name, the state of the sync
 * and the sign-out, no health data. Onboarding
 * and consent are not done in the app yet: an incomplete profile is sent to the web.
 */
export function HomeScreen() {
  const session = useSession();
  const sync = useSync();
  const signOut = useSignOut(session.signOut);
  // Only rendered under `SignedInGate`; the narrowing is for the types.
  if (session.status !== 'signed-in') return null;
  const { me } = session;
  const syncState = syncText(sync);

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
      {syncState !== null ? <Text style={styles.text}>{syncState}</Text> : null}
      {!sync.isRunning && sync.issue !== null ? (
        <Button label="Réessayer" onPress={() => void sync.refresh()} />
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
