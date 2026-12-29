import type { ComponentRef, Ref } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, type View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'plain' | 'danger';

interface ButtonProps {
  ref?: Ref<ComponentRef<typeof View>>;
  label: string;
  /** What the screen readers say instead of the label. */
  spoken?: string | undefined;
  icon?: IconName;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  /** An action in progress: the button is disabled and says it is busy. */
  busy?: boolean;
  /** What the action does, when its label does not say it all. */
  accessibilityHint?: string | undefined;
}

/** A full-width button of at least `theme.size.button`, its label as its accessible name. */
export function Button({
  ref,
  label,
  spoken,
  icon,
  onPress,
  variant = 'primary',
  disabled = false,
  busy = false,
  accessibilityHint,
}: ButtonProps) {
  const isDisabled = disabled || busy;
  // The danger button is never dimmed at rest: red on red would not be readable (critique, A1).
  const isDanger = variant === 'danger';
  const isDangerOff = isDanger && disabled && !busy;
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles[variant],
        (pressed || (isDisabled && !isDanger)) && styles.dimmed,
        isDangerOff && styles.dangerOff,
      ]}
    >
      {busy ? <ActivityIndicator color={INKS[variant]} /> : null}
      {icon === undefined ? null : (
        <Icon name={icon} size={theme.iconSize.xl} color={INKS[variant]} />
      )}
      <Text style={[styles.label, styles[`${variant}Label`], isDangerOff && styles.dangerOffLabel]}>
        {label}
      </Text>
    </Pressable>
  );
}

const INKS: Record<ButtonVariant, string> = {
  primary: theme.color.accentInk,
  secondary: theme.color.textHigh,
  plain: theme.color.textHigh,
  danger: theme.color.danger,
};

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
  /** Text alone, for the lesser of two actions. */
  plain: {},
  /** On `abyss`, `surface0` or `surface1` only (contrast). */
  danger: {
    backgroundColor: theme.color.dangerSoft,
  },
  dangerOff: {
    backgroundColor: theme.color.surface1,
  },
  dimmed: {
    opacity: theme.opacity.busy,
  },
  label: {
    ...nativeTextVariant('bodyStrong'),
    flexShrink: 1,
    textAlign: 'center',
  },
  primaryLabel: {
    color: theme.color.accentInk,
  },
  secondaryLabel: {
    color: theme.color.textHigh,
  },
  plainLabel: {
    color: theme.color.textMed,
  },
  dangerLabel: {
    color: theme.color.danger,
  },
  dangerOffLabel: {
    color: theme.color.textMuted,
  },
});
