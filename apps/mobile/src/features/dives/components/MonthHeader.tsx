import type { MonthTotal } from '@e-deep/client/dives';
import {
  capitalize,
  formatDiveCount,
  formatHoursMinutes,
  formatMonthYear,
} from '@e-deep/client/format';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

import { spokenMonth } from '../diveText';

interface MonthHeaderProps {
  /** `YYYY-MM` */
  month: string;
  total: MonthTotal;
}

export const MonthHeader = memo(function MonthHeader({ month, total }: MonthHeaderProps) {
  return (
    <View
      style={styles.header}
      accessible
      accessibilityRole="header"
      accessibilityLabel={spokenMonth(month, total)}
    >
      <Text style={styles.month}>{capitalize(formatMonthYear(month))}</Text>
      <Text style={styles.total}>
        {`${formatDiveCount(total.count)} · ${formatHoursMinutes(total.minutes)}`}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: theme.space[3],
    paddingTop: theme.space[2],
    paddingHorizontal: theme.space[1],
  },
  month: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  total: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
    fontVariant: ['tabular-nums'],
  },
});
