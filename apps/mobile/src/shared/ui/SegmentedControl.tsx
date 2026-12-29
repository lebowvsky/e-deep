import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

import { Icon } from './Icon';

interface SegmentedControlProps<Value extends string> {
  options: readonly { value: Value; label: string }[];
  /** `null`: nothing chosen yet. */
  value: Value | null;
  onChange: (value: Value) => void;
  /** Said before each choice when nothing else names the control: « Gaz, Nitrox 32 ». */
  label?: string;
  /** What a press on the selected choice does, if anything. */
  selectedHint?: string | undefined;
  /** One choice per line, for an enlarged text. */
  isStacked?: boolean;
}

/** One choice among a few, all visible. The segments wrap when they do not fit. */
export function SegmentedControl<Value extends string>({
  options,
  value,
  onChange,
  label,
  selectedHint,
  isStacked = false,
}: SegmentedControlProps<Value>) {
  return (
    <View style={[styles.control, isStacked && styles.stacked]} accessibilityRole="radiogroup">
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            // React Native says « radio button, checked » on iOS, in English whatever the language.
            accessibilityRole={isIos ? 'button' : 'radio'}
            accessibilityLabel={label === undefined ? option.label : `${label}, ${option.label}`}
            accessibilityHint={selected ? selectedHint : undefined}
            accessibilityState={isIos ? { selected } : { selected, checked: selected }}
            accessibilityValue={{ text: `${index + 1} sur ${options.length}` }}
            hitSlop={HIT_SLOP}
            onPress={() => onChange(option.value)}
            style={[
              styles.segment,
              isStacked && styles.stackedSegment,
              selected && styles.selected,
            ]}
          >
            {/* The background alone is too close to the one of the control (1.69:1). */}
            {selected ? <Icon name="check" color={theme.color.textHigh} /> : null}
            <Text style={[styles.label, selected && styles.selectedLabel]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const isIos = Platform.OS === 'ios';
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
  stacked: {
    flexDirection: 'column',
    flexWrap: 'nowrap',
  },
  segment: {
    flexGrow: 1,
    flexDirection: 'row',
    gap: theme.space[1],
    minHeight: theme.size.segment,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space[3],
    borderRadius: theme.radius.pill,
  },
  stackedSegment: {
    minHeight: theme.hitTarget,
  },
  selected: { backgroundColor: theme.color.surface3 },
  label: {
    ...nativeTextVariant('label'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
  selectedLabel: { color: theme.color.textHigh },
});
