import { Pressable, StyleSheet, Text, View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

interface SegmentedControlProps<Value extends string> {
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
}

/** One choice among a few, all visible. The segments wrap when the text is enlarged. */
export function SegmentedControl<Value extends string>({
  options,
  value,
  onChange,
}: SegmentedControlProps<Value>) {
  return (
    <View style={styles.control} accessibilityRole="radiogroup">
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ selected, checked: selected }}
            accessibilityValue={{ text: `${index + 1} sur ${options.length}` }}
            hitSlop={HIT_SLOP}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && styles.selected]}
          >
            <Text style={[styles.label, selected && styles.selectedLabel]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const MARGIN = (theme.size.segmented - theme.size.segment) / 2;
const HIT_SLOP = (theme.hitTarget - theme.size.segment) / 2;

const styles = StyleSheet.create({
  control: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    minHeight: theme.size.segmented,
    padding: MARGIN,
    borderRadius: theme.size.segmented / 2,
    backgroundColor: theme.color.surface0,
  },
  segment: {
    flexGrow: 1,
    minHeight: theme.size.segment,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space[3],
    borderRadius: theme.radius.pill,
  },
  selected: { backgroundColor: theme.color.surface3 },
  label: {
    ...nativeTextVariant('label'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
  selectedLabel: { color: theme.color.textHigh },
});
