import type { NativeStackNavigationOptions } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

/** An action in words at the end of a header, as screen options. Neutral: the accent is elsewhere. */
export function headerTextButton(label: string, onPress: () => void): NativeStackNavigationOptions {
  if (Platform.OS !== 'ios') {
    return {
      headerRight: () => (
        <Pressable
          accessibilityRole="button"
          android_ripple={RIPPLE}
          style={styles.button}
          onPress={onPress}
        >
          <Text style={styles.label}>{label}</Text>
        </Pressable>
      ),
    };
  }
  const { fontSize, fontWeight } = nativeTextVariant('bodyStrong');
  return {
    unstable_headerRightItems: () => [
      {
        type: 'button',
        label,
        labelStyle: { fontSize, fontWeight: String(fontWeight), color: theme.color.textHigh },
        tintColor: theme.color.textHigh,
        onPress,
      },
    ],
  };
}

const RIPPLE = { color: theme.ripple, borderless: true };

const styles = StyleSheet.create({
  button: {
    minHeight: theme.hitTarget,
    justifyContent: 'center',
    paddingHorizontal: theme.space[2],
  },
  label: {
    ...nativeTextVariant('label'),
    color: theme.color.textHigh,
  },
});
