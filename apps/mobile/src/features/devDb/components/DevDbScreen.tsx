import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSession } from '@/features/auth/session/SessionProvider';
import { textVariant, theme } from '@/theme/theme';

import { DEV_DIVER_ID, useDevDatabase, type DevDatabaseState } from '../useDevDatabase';

const BACKUP_TEXT = {
  true: 'Oui',
  false: 'Non',
  null: 'Sans objet (Android : allowBackup désactivé)',
} as const;

/**
 * Development-only: the encryption of the development diver's database, and its purge. Signed out
 * only: opening that database closes the diver's, and its purge deletes the session.
 */
export function DevDbScreen() {
  const { status } = useSession();
  if (status === 'signed-out') return <DevDbPanel />;
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      {status === 'loading' ? null : (
        <Text style={[styles.value, styles.notice]}>Déconnecte-toi pour utiliser cet écran.</Text>
      )}
    </SafeAreaView>
  );
}

function DevDbPanel() {
  const { state, purge } = useDevDatabase();
  const isPurging = state.status === 'purging';

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Row label="Plongeur de développement" value={DEV_DIVER_ID} />
        <Details state={state} />
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: isPurging, busy: isPurging }}
          disabled={isPurging}
          onPress={purge}
          style={({ pressed }) => [styles.button, (pressed || isPurging) && styles.buttonBusy]}
        >
          <Text style={styles.buttonLabel}>Purger</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Details({ state }: { state: DevDatabaseState }) {
  switch (state.status) {
    case 'opening':
      return <Text style={styles.value}>Ouverture de la base…</Text>;
    case 'open':
      return (
        <>
          <Row label="Version SQLCipher" value={state.cipherVersion} />
          <Row label="Base locale" value={state.storeWorks ? 'Fonctionne' : 'En échec'} />
          <Row label="Dossier de la base" value={state.directory} />
          <Row
            label="Exclu de la sauvegarde iCloud"
            value={BACKUP_TEXT[`${state.excludedFromBackup}`]}
          />
        </>
      );
    case 'failed':
      return <Status text={`Ouverture refusée : ${state.errorName}`} isError />;
    case 'purging':
      return <Text style={styles.value}>Purge en cours…</Text>;
    case 'purged':
      return <Status text="Données locales purgées : base, clé et session supprimées." />;
    case 'purgeFailed':
      return <Status text={`Échec de la purge : ${state.errorName}`} isError />;
  }
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label} : ${value}`}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value} selectable>
        {value}
      </Text>
    </View>
  );
}

function Status({ text, isError = false }: { text: string; isError?: boolean }) {
  return (
    <Text
      style={[styles.status, isError ? styles.error : styles.success]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.color.abyss,
  },
  content: {
    padding: theme.space[4],
    gap: theme.space[3],
  },
  notice: {
    padding: theme.space[4],
  },
  row: {
    gap: theme.space[1],
    padding: theme.space[3],
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface1,
  },
  label: {
    ...textVariant('caption'),
    color: theme.color.textLow,
  },
  value: {
    ...textVariant('body'),
    color: theme.color.textMed,
  },
  status: {
    ...textVariant('bodyMed'),
  },
  success: { color: theme.color.success },
  error: { color: theme.color.danger },
  button: {
    minHeight: theme.hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space[5],
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.dangerSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.dangerLine,
  },
  buttonBusy: {
    opacity: theme.opacity.busy,
  },
  buttonLabel: {
    ...textVariant('button'),
    color: theme.color.danger,
  },
});
