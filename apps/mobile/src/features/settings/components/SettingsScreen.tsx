import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AlertBanner } from '@/features/auth/components/AlertBanner';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import { useSettingsSignOut } from '../hooks/useSettingsSignOut';

/** The « Réglages » tab, reduced to the sign-out until M5 (screen 70). */
export function SettingsScreen() {
  const { isBusy, failure, askSignOut } = useSettingsSignOut();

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
            accessibilityState={{ disabled: isBusy, busy: isBusy }}
            disabled={isBusy}
            android_ripple={RIPPLE}
            onPress={askSignOut}
            style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
          >
            {isBusy ? (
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
