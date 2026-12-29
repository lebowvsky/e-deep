import type { ComponentRef, Ref } from 'react';
import { Pressable, StyleSheet, Text, type View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

interface InlineLinkProps {
  ref?: Ref<ComponentRef<typeof View>>;
  label: string;
  /** What the screen readers say instead of the label. */
  spoken?: string | undefined;
  accessibilityHint?: string | undefined;
  onPress: () => void;
}

/** An action in a text or a banner, underlined, its target as large as a button's. */
export function InlineLink({ ref, label, spoken, accessibilityHint, onPress }: InlineLinkProps) {
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={styles.link}
    >
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: {
    minWidth: theme.hitTarget,
    minHeight: theme.hitTarget,
    justifyContent: 'center',
  },
  label: {
    ...nativeTextVariant('label'),
    color: theme.color.textHigh,
    textDecorationLine: 'underline',
  },
});
