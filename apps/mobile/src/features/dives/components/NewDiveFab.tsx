import { Pressable, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

/** The extended floating button of Android, over the end of the log (screen 10). */
export function NewDiveFab({ onPress }: { onPress: () => void }) {
  return (
    <SafeAreaView edges={BOTTOM} pointerEvents="box-none" style={styles.area}>
      <Pressable
        accessibilityRole="button"
        android_ripple={RIPPLE}
        style={styles.button}
        onPress={onPress}
      >
        <Icon name="add" size={theme.icon.button} color={theme.color.accentInk} />
        <Text style={styles.label}>Nouvelle plongée</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const BOTTOM = ['bottom'] as const;
const RIPPLE = { color: theme.ripple };

const styles = StyleSheet.create({
  // Over the whole list, from just above it: TalkBack, which sorts by position and not by the order of the
  // tree, reads the button before the list.
  area: {
    position: 'absolute',
    top: -StyleSheet.hairlineWidth,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    padding: theme.space[4],
  },
  button: {
    minHeight: theme.fab,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    paddingHorizontal: theme.space[5],
    borderRadius: theme.radius.lg,
    overflow: 'hidden',
    backgroundColor: theme.color.accent,
    boxShadow: theme.shadow.raised,
  },
  label: {
    ...nativeTextVariant('label'),
    color: theme.color.accentInk,
  },
});
