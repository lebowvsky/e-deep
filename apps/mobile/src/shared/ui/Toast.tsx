import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { nativeTextVariant, theme } from '@/theme/theme';

import { Icon, type IconName } from './Icon';

/** A short message over the bottom of a screen, which it leaves usable. Whoever shows it announces it. */
export function Toast({ icon, message }: { icon: IconName; message: string }) {
  return (
    <SafeAreaView edges={BOTTOM} pointerEvents="none" style={styles.area}>
      <View accessible style={styles.toast}>
        <Icon name={icon} size={theme.iconSize.xl} />
        <Text style={styles.message}>{message}</Text>
      </View>
    </SafeAreaView>
  );
}

const BOTTOM = ['bottom'] as const;

const styles = StyleSheet.create({
  area: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: theme.space[4],
  },
  toast: {
    minHeight: theme.size.toast,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    paddingVertical: theme.space[3],
    paddingHorizontal: theme.space[4],
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface2,
    boxShadow: theme.shadow.raised,
  },
  message: {
    ...nativeTextVariant('secondary'),
    flex: 1,
    color: theme.color.textHigh,
  },
});
