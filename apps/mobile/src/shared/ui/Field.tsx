import type { ComponentRef, ReactNode, Ref } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type TextInput,
  type TextInputProps,
} from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

import { spokenField, type FieldIssues } from './fieldText';
import { Icon, type IconName } from './Icon';
import { NamedTextInput } from './NamedTextInput';

interface FieldFrameProps extends FieldIssues {
  label: string;
  required?: boolean | undefined;
  hint?: string | undefined;
  children: ReactNode;
}

/**
 * The label over a field and the help or the message under it. Both are hidden from the screen
 * readers: the field says them in its own name, in one go.
 */
export function FieldFrame({
  label,
  required = false,
  hint,
  error,
  warning,
  children,
}: FieldFrameProps) {
  return (
    <View style={styles.frame}>
      <Text style={styles.label} {...DECORATIVE}>
        {label}
        {required ? <Text style={styles.star}>{'\u00a0*'}</Text> : null}
      </Text>
      {children}
      <FieldNote hint={hint} error={error} warning={warning} />
    </View>
  );
}

export function FieldNote({ hint, error, warning }: FieldIssues & { hint?: string | undefined }) {
  const message = error ?? warning;
  if (message === undefined) {
    return hint === undefined ? null : (
      <Text style={styles.hint} {...DECORATIVE}>
        {hint}
      </Text>
    );
  }
  const isError = error !== undefined;
  return (
    <View style={styles.message} {...DECORATIVE}>
      <Icon
        name={isError ? 'error' : 'warning'}
        color={isError ? theme.color.danger : theme.color.warning}
      />
      <Text style={[styles.messageText, isError ? styles.errorText : styles.warningText]}>
        {message}
      </Text>
    </View>
  );
}

const boxStyle = (isActive: boolean, { error, warning }: FieldIssues) => [
  styles.box,
  warning !== undefined && styles.warningBox,
  error !== undefined && styles.errorBox,
  isActive && styles.activeBox,
];

interface ButtonFieldProps extends FieldIssues {
  ref?: Ref<ComponentRef<typeof View>>;
  label: string;
  required?: boolean;
  hint?: string | undefined;
  /** What is chosen, `null` without a choice. */
  value: string | null;
  /** The value in whole words. */
  spokenValue: string;
  placeholder: string;
  leading?: IconName;
  trailing: IconName;
  /** Its picker is open. */
  isActive?: boolean;
  onPress: () => void;
}

/** A field that opens a picker. */
export function ButtonField({
  ref,
  label,
  required,
  hint,
  error,
  warning,
  value,
  spokenValue,
  placeholder,
  leading,
  trailing,
  isActive = false,
  onPress,
}: ButtonFieldProps) {
  const issues = { error, warning };
  return (
    <FieldFrame label={label} required={required} hint={hint} {...issues}>
      <Pressable
        ref={ref}
        accessibilityRole="button"
        accessibilityLabel={spokenField({
          label,
          required: required ?? false,
          value: spokenValue,
          hint,
          ...issues,
        })}
        android_ripple={RIPPLE}
        style={boxStyle(isActive, issues)}
        onPress={onPress}
      >
        {leading === undefined ? null : <Icon name={leading} size={theme.iconSize.xl} />}
        <Text style={[styles.value, value === null && styles.placeholder]}>
          {value ?? placeholder}
        </Text>
        <Icon
          name={error === undefined ? trailing : 'error'}
          size={theme.iconSize.xl}
          color={error === undefined ? theme.color.textLow : theme.color.danger}
        />
      </Pressable>
    </FieldFrame>
  );
}

type InputFieldProps = FieldIssues &
  Omit<TextInputProps, 'style' | 'accessibilityLabel' | 'editable'> & {
    ref?: Ref<ComponentRef<typeof TextInput>>;
    label: string;
    /** Whole words, when the label counts on what is around it. */
    spokenLabel?: string | undefined;
    required?: boolean | undefined;
    hint?: string | undefined;
    spokenHint?: string | undefined;
    leading?: IconName | undefined;
    /** « m », and in whole words « mètres ». */
    unit?: { short: string; spoken: string };
    isActive: boolean;
    isDisabled?: boolean;
    /** At the end of the box, in place of the error icon. */
    trailing?: ReactNode;
  };

/** A field typed on the keyboard. */
export function InputField({
  ref,
  label,
  spokenLabel = label,
  required,
  hint,
  spokenHint = hint,
  error,
  warning,
  leading,
  unit,
  isActive,
  isDisabled = false,
  trailing,
  ...input
}: InputFieldProps) {
  const issues = { error, warning };
  return (
    <FieldFrame label={label} required={required} hint={hint} {...issues}>
      <View style={boxStyle(isActive, issues)}>
        {leading === undefined ? null : <Icon name={leading} size={theme.iconSize.xl} />}
        <NamedTextInput
          ref={ref}
          name={spokenField({
            label: spokenLabel,
            required: required ?? false,
            unit: unit === undefined ? undefined : `en ${unit.spoken}`,
            hint: spokenHint,
            ...issues,
          })}
          placeholderTextColor={theme.color.textLow}
          cursorColor={theme.color.accent}
          selectionColor={theme.color.accent}
          keyboardAppearance="dark"
          style={[
            input.multiline === true ? styles.area : styles.input,
            isDisabled && styles.disabledInput,
          ]}
          editable={!isDisabled}
          accessibilityState={{ disabled: isDisabled }}
          {...input}
        />
        {unit === undefined ? null : (
          <Text style={styles.unit} {...DECORATIVE}>
            {unit.short}
          </Text>
        )}
        {trailing ??
          (error === undefined ? null : (
            <Icon name="error" size={theme.iconSize.xl} color={theme.color.danger} />
          ))}
      </View>
    </FieldFrame>
  );
}

/** Said by the name of the field beside it. */
const DECORATIVE = {
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;
const RIPPLE = { color: theme.ripple };

const styles = StyleSheet.create({
  frame: {
    gap: theme.space[2],
  },
  label: {
    ...nativeTextVariant('label'),
    color: theme.color.textMed,
  },
  star: {
    color: theme.color.textHigh,
  },
  box: {
    minHeight: theme.size.field,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
    paddingHorizontal: theme.space[4],
    borderRadius: Platform.OS === 'android' ? theme.radius.sm : theme.radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.lineField,
    backgroundColor: Platform.OS === 'android' ? theme.color.abyss : theme.color.surface0,
  },
  warningBox: {
    borderColor: theme.color.warning,
  },
  errorBox: {
    borderColor: theme.color.danger,
  },
  // An outline, not a thicker border: the content does not move.
  activeBox: {
    borderColor: theme.color.textHigh,
    outlineWidth: theme.size.avatarRing,
    outlineColor: theme.color.textHigh,
  },
  value: {
    ...nativeTextVariant('body'),
    flex: 1,
    paddingVertical: theme.space[2],
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
  placeholder: {
    color: theme.color.textLow,
  },
  input: {
    ...nativeTextVariant('body'),
    // The line height of the scale moves the text of a one-line field off its centre.
    lineHeight: undefined,
    flex: 1,
    minHeight: theme.size.field,
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
  disabledInput: {
    color: theme.color.textMuted,
  },
  area: {
    ...nativeTextVariant('body'),
    flex: 1,
    minHeight: theme.size.notesMin,
    paddingVertical: theme.space[3],
    textAlignVertical: 'top',
    color: theme.color.textHigh,
  },
  unit: {
    ...nativeTextVariant('body'),
    color: theme.color.textMed,
  },
  hint: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
  },
  message: {
    flexDirection: 'row',
    gap: theme.space[2],
  },
  messageText: {
    ...nativeTextVariant('caption'),
    flex: 1,
  },
  errorText: {
    color: theme.color.danger,
  },
  warningText: {
    color: theme.color.warning,
  },
});
