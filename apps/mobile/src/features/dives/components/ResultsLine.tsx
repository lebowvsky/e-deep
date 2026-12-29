import { SORT_OPTIONS, type DivesSort, type DivesSummary } from '@e-deep/client/dives';
import { formatDiveCount, formatHoursMinutes } from '@e-deep/client/format';
import type { ComponentRef, Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import { foundDives, spokenTotal } from '../diveText';

interface ResultsLineProps {
  /** How many dives are shown. */
  ref?: Ref<ComponentRef<typeof Text>>;
  summary: DivesSummary;
  /** A search counts the dives it found, without their total time. */
  isSearch: boolean;
  sort: DivesSort;
  onSort: () => void;
}

/** How many dives are shown, and in which order. */
export function ResultsLine({ ref, summary, isSearch, sort, onSort }: ResultsLineProps) {
  const { count, totalMinutes } = summary;
  const isCountOnly = isSearch || count === 0;
  const sortLabel = SORT_OPTIONS.find(({ value }) => value === sort)?.label ?? '';
  return (
    <View style={styles.line}>
      <Text
        ref={ref}
        style={styles.total}
        accessibilityLabel={
          isCountOnly ? foundDives(count) : spokenTotal({ count, minutes: totalMinutes })
        }
      >
        {isCountOnly
          ? foundDives(count)
          : `${formatDiveCount(count)} · ${formatHoursMinutes(totalMinutes)}`}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Trier : ${sortLabel.toLowerCase()}`}
        onPress={onSort}
        style={styles.sort}
      >
        <Icon name="sort" size={theme.iconSize.lg} />
        <Text style={styles.sortLabel}>{sortLabel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: theme.space[3],
  },
  total: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
  sort: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
    minHeight: theme.hitTarget,
  },
  sortLabel: {
    ...nativeTextVariant('label'),
    color: theme.color.textHigh,
  },
});
