import type { LoggedDive } from '@e-deep/client/dives';
import { formatDiveDayMonthYear, formatDiveWeekday, formatOneDecimal } from '@e-deep/client/format';
import { othersInTeam } from '@e-deep/client/model';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AvatarGroup } from '@/shared/ui/AvatarGroup';
import { HighlightedText } from '@/shared/ui/HighlightedText';
import { nativeTextVariant, theme } from '@/theme/theme';

import { spokenDive } from '../diveText';

interface DiveCardProps {
  dive: LoggedDive;
  /** The deepest dive of the log: the only depth in the accent colour. */
  isDeepest: boolean;
  /** The searched words, to stand out in the site and the place. */
  search?: string;
  /** Outside the months (sorted by depth, by duration), the date needs its year. */
  withYear?: boolean;
}

/** A dive of the log, read as one element. It opens nothing until the detail exists (M1, lot 5). */
export const DiveCard = memo(function DiveCard({
  dive,
  isDeepest,
  search = '',
  withYear = false,
}: DiveCardProps) {
  const others = othersInTeam(dive.team);
  const day = withYear ? formatDiveDayMonthYear(dive.date) : formatDiveWeekday(dive.date);
  return (
    <View style={styles.card} accessible accessibilityLabel={spokenDive(dive, isDeepest, withYear)}>
      <View style={styles.head}>
        <View style={styles.titles}>
          <Text style={styles.number}>{`n° ${dive.number} · ${day}`}</Text>
          <HighlightedText style={styles.site} text={dive.site.name} query={search} />
          {dive.site.place !== null ? (
            <HighlightedText style={styles.place} text={dive.site.place} query={search} />
          ) : null}
        </View>
        {others.length > 0 ? <AvatarGroup members={others} /> : null}
      </View>
      <View style={styles.metrics}>
        <Text style={[styles.metric, isDeepest && styles.deepest]}>
          {formatOneDecimal(dive.depthMaxM)}
          <Text style={styles.unit}>{'\u00A0m'}</Text>
        </Text>
        <Text style={styles.metric}>
          {dive.durationMin}
          <Text style={styles.unit}>{'\u00A0min'}</Text>
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    gap: theme.space[3],
    padding: theme.space[4],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface1,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: theme.space[3],
  },
  titles: {
    flex: 1,
    gap: theme.space[1],
  },
  number: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
    fontVariant: ['tabular-nums'],
  },
  site: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  place: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textLow,
  },
  metrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: theme.space[6],
    rowGap: theme.space[1],
  },
  metric: {
    ...nativeTextVariant('metric'),
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
  deepest: {
    color: theme.color.accent,
  },
  unit: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
  },
});
