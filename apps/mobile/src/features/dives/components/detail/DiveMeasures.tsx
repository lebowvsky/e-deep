import { StyleSheet, Text, View } from 'react-native';

import { useIsLargeText } from '@/shared/lib/useIsLargeText';
import { nativeTextVariant, theme } from '@/theme/theme';

import { measuresOf } from '../../detailText';
import type { LogbookDive } from '../../toLoggedDive';

interface DiveMeasuresProps {
  dive: LogbookDive;
  /** The deepest dive of the log: the only depth in the accent colour. */
  isRecord: boolean;
}

/** Depth, duration, water and visibility: two by two, or in one column with an enlarged text. */
export function DiveMeasures({ dive, isRecord }: DiveMeasuresProps) {
  const isLargeText = useIsLargeText();
  const [depth, duration, water, visibility] = measuresOf(dive, isRecord).map((measure, index) => (
    <View
      key={measure.label}
      style={[styles.tile, !isLargeText && styles.half]}
      accessible
      accessibilityLabel={measure.spoken}
    >
      <Text style={styles.label}>{measure.label}</Text>
      <Text
        style={[
          styles.value,
          index === 0 && isRecord && styles.record,
          measure.isMissing === true && styles.missing,
        ]}
      >
        {measure.value}
        {measure.unit !== undefined ? (
          <Text style={styles.unit}>{`\u00A0${measure.unit}`}</Text>
        ) : null}
      </Text>
      {measure.caption !== undefined ? <Text style={styles.caption}>{measure.caption}</Text> : null}
    </View>
  ));
  const pair = isLargeText ? styles.column : styles.row;
  return (
    <View style={styles.column}>
      <View style={pair}>
        {depth}
        {duration}
      </View>
      <View style={pair}>
        {water}
        {visibility}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  column: {
    gap: theme.space[3],
  },
  row: {
    flexDirection: 'row',
    gap: theme.space[3],
  },
  half: {
    flex: 1,
  },
  tile: {
    gap: theme.space[1],
    paddingVertical: theme.tilePad,
    paddingHorizontal: theme.space[4],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface1,
  },
  label: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
  },
  value: {
    ...nativeTextVariant('metricLg'),
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
  record: {
    color: theme.color.accent,
  },
  missing: {
    color: theme.color.textLow,
  },
  unit: {
    ...nativeTextVariant('body'),
    color: theme.color.textMed,
  },
  caption: {
    ...nativeTextVariant('caption'),
    color: theme.color.textMed,
  },
});
