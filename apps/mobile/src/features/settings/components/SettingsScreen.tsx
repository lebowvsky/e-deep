import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AlertBanner } from '@/features/auth/components/AlertBanner';
import { useSignOut } from '@/features/auth/hooks/useSignOut';
import { useSession } from '@/features/auth/session/SessionProvider';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

/** Screen 72, drawn by the system: only its content is ours. */
function confirmSignOut(onConfirm: () => void): void {
  Alert.alert(
    'Se déconnecter ?',
    'Les données de cet appareil seront effacées. Ton carnet reste sur ton compte.',
    [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Se déconnecter', style: 'destructive', onPress: onConfirm },
    ],
    { cancelable: true },
  );
}

/** The « Réglages » tab, reduced to the sign-out until M5 (screen 70). */
export function SettingsScreen() {
  const session = useSession();
  const { isSigningOut, failure, signOut } = useSignOut(session.signOut);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      {failure !== null ? <AlertBanner message={failure} /> : null}
      <View style={styles.section}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          Session
        </Text>
        <View style={styles.group}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: isSigningOut, busy: isSigningOut }}
            disabled={isSigningOut}
            android_ripple={RIPPLE}
            onPress={() => confirmSignOut(signOut)}
            style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
          >
            {isSigningOut ? (
              <ActivityIndicator color={theme.color.textMed} />
            ) : (
              <Icon name="signOut" size={theme.iconSize.xxl} />
            )}
            <Text style={styles.cellLabel}>Se déconnecter</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const RIPPLE = { color: theme.ripple } as const;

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
  section: {
    gap: theme.space[2],
  },
  sectionTitle: {
    ...nativeTextVariant('label'),
    color: theme.color.textMed,
    paddingHorizontal: theme.space[1],
  },
  group: {
    overflow: 'hidden',
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface1,
  },
  cell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    minHeight: theme.size.cell,
    paddingVertical: theme.space[3],
    paddingHorizontal: theme.space[4],
  },
  pressed: {
    backgroundColor: theme.color.surface2,
  },
  cellLabel: {
    ...nativeTextVariant('body'),
    flexShrink: 1,
    color: theme.color.textHigh,
  },
});
