import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

interface SwitchRowProps {
  label: string;
  /** Under the label. */
  hint: string;
  /** Said after them: what the row shows elsewhere. */
  spokenMore?: string | undefined;
  value: boolean;
  onChange: (value: boolean) => void;
}

/** A setting on or off: the whole row turns the switch, and is one element for the screen readers. */
export function SwitchRow({ label, hint, spokenMore, value, onChange }: SwitchRowProps) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={[label, hint, spokenMore].filter((part) => part !== undefined).join(', ')}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={styles.row}
    >
      <View style={styles.texts}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.hint}>{hint}</Text>
      </View>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Switch
          value={value}
          trackColor={TRACK}
          ios_backgroundColor={theme.color.surface3}
          thumbColor={theme.color.textHigh}
        />
      </View>
    </Pressable>
  );
}

const TRACK = { false: theme.color.surface3, true: theme.color.accent };

const styles = StyleSheet.create({
  row: {
    minHeight: theme.hitTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
  },
  texts: {
    flex: 1,
  },
  label: {
    ...nativeTextVariant('body'),
    color: theme.color.textHigh,
  },
  hint: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
  },
});
