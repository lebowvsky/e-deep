import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AlertBanner } from '@/features/auth/components/AlertBanner';
import { useSession } from '@/features/auth/session/SessionProvider';
import { appVersion } from '@/shared/config/version';
import { nativeTextVariant, theme } from '@/theme/theme';

import { useSettingsSignOut } from '../hooks/useSettingsSignOut';
import { AccountCell } from './AccountCell';
import { ActionCell, cellStyles, Section } from './SettingsCells';
import { SyncSection } from './SyncSection';

const NO_VERSION = '—';

/** The « Réglages » tab (screen 70). */
export function SettingsScreen() {
  const session = useSession();
  const router = useRouter();
  const { busy, failure, askSignOut } = useSettingsSignOut();
  const version = appVersion() ?? NO_VERSION;
  // Only rendered under `SignedInGate`; the narrowing is for the types.
  if (session.status !== 'signed-in') return null;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Section
        title="Compte"
        help="Pour modifier ton profil ou ton mot de passe, passe par edeep-diving.com."
      >
        <AccountCell me={session.me} />
      </Section>
      <SyncSection session={session} />
      {failure !== null ? <AlertBanner message={failure} /> : null}
      <Section title="Session">
        <ActionCell
          icon="signOut"
          label="Se déconnecter"
          isBusy={busy === 'here'}
          isDisabled={busy !== null}
          isSeparated
          onPress={() => askSignOut('here')}
        />
        <ActionCell
          icon="allDevices"
          label="Déconnecter tous les appareils"
          isBusy={busy === 'everywhere'}
          isDisabled={busy !== null}
          onPress={() => askSignOut('everywhere')}
        />
      </Section>
      <Section title="Zone sensible">
        <ActionCell
          icon="delete"
          label="Supprimer mon compte"
          isDanger
          isDisabled={busy !== null}
          onPress={() => router.navigate('/delete-account')}
        />
      </Section>
      <Section title="À propos">
        <View accessible accessibilityLabel={`Version ${version}`} style={cellStyles.cell}>
          <Text style={[cellStyles.label, styles.versionLabel]}>Version</Text>
          <Text style={styles.version}>{version}</Text>
        </View>
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.color.abyss,
  },
  content: {
    gap: theme.space[6],
    paddingTop: theme.space[4],
    paddingHorizontal: theme.space[4],
    paddingBottom: theme.space[5],
  },
  versionLabel: { flexGrow: 1 },
  version: {
    ...nativeTextVariant('body'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
});
