import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

interface ConsentCheckboxProps {
  text: string;
  isChecked: boolean;
  isDisabled: boolean;
  onChange: (isChecked: boolean) => void;
}

/** The whole text of the consent, never ticked in advance (D38): the block is the target. */
export function ConsentCheckbox({ text, isChecked, isDisabled, onChange }: ConsentCheckboxProps) {
  return (
    <Pressable
      accessibilityLabel={text}
      {...(Platform.OS === 'ios'
        ? // React Native says « checkbox, checked » there, in English whatever the language.
          {
            accessibilityRole: 'button',
            accessibilityState: { disabled: isDisabled },
            accessibilityValue: { text: isChecked ? 'case cochée' : 'case non cochée' },
          }
        : {
            accessibilityRole: 'checkbox',
            accessibilityState: { checked: isChecked, disabled: isDisabled },
          })}
      disabled={isDisabled}
      onPress={() => onChange(!isChecked)}
      style={[styles.block, isChecked && styles.checkedBlock]}
    >
      <View style={[styles.box, isChecked && styles.checkedBox]}>
        {isChecked ? (
          <Icon name="check" size={theme.iconSize.md} color={theme.color.accentInk} />
        ) : null}
      </View>
      <Text style={styles.text}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.space[3],
    padding: theme.space[4],
    borderRadius: theme.radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.lineField,
    backgroundColor: theme.color.surface1,
  },
  checkedBlock: {
    borderColor: theme.color.accent,
  },
  box: {
    width: theme.icon.button,
    height: theme.icon.button,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.sm,
    borderWidth: theme.size.avatarRing,
    borderColor: theme.color.lineField,
  },
  checkedBox: {
    borderColor: theme.color.accent,
    backgroundColor: theme.color.accent,
  },
  text: {
    ...nativeTextVariant('secondary'),
    flex: 1,
    color: theme.color.textHigh,
  },
});
