import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

export type ButtonVariant = 'primary' | 'secondary';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  /** An action in progress: the button is disabled and says it is busy. */
  busy?: boolean;
}

/** A full-width button of at least `theme.size.button`, its label as its accessible name. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  busy = false,
}: ButtonProps) {
  const isPrimary = variant === 'primary';
  const isDisabled = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        isPrimary ? styles.primary : styles.secondary,
        (pressed || isDisabled) && styles.dimmed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={isPrimary ? theme.color.accentInk : theme.color.textHigh} />
      ) : null}
      <Text style={[styles.label, isPrimary ? styles.primaryLabel : styles.secondaryLabel]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: theme.size.button,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space[2],
    paddingVertical: theme.space[3],
    paddingHorizontal: theme.space[6],
    borderRadius: theme.radius.pill,
  },
  primary: {
    backgroundColor: theme.color.accent,
  },
  secondary: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.lineField,
    backgroundColor: theme.color.controlFill,
  },
  dimmed: {
    opacity: theme.opacity.busy,
  },
  label: {
    ...nativeTextVariant('bodyStrong'),
  },
  primaryLabel: {
    color: theme.color.accentInk,
  },
  secondaryLabel: {
    color: theme.color.textHigh,
  },
});
