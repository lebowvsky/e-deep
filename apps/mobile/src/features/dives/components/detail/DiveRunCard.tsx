import { stopShare } from '@e-deep/client/dives';
import { formatExitTime, formatImmersionTime } from '@e-deep/client/format';
import { StyleSheet, Text, View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

import { runFacts, spokenTime } from '../../detailText';
import { spokenDuration } from '../../diveText';
import type { LogbookDive } from '../../toLoggedDive';
import { DetailCard, FactRows, type Completion } from './DetailCard';

interface DiveRunCardProps {
  dive: LogbookDive;
  completion?: Completion | undefined;
}

/** « Déroulé »: from the immersion to the exit, then the stops. No profile curve in V1. */
export function DiveRunCard({ dive, completion }: DiveRunCardProps) {
  const { date, utcOffsetMinutes, durationMin, safetyStop } = dive;
  const immersion = formatImmersionTime(date, utcOffsetMinutes);
  const exit = formatExitTime(date, utcOffsetMinutes, durationMin);
  return (
    <DetailCard title="Déroulé" completion={completion}>
      <View style={styles.times}>
        <Time label="Immersion" value={immersion} spoken={spokenTime(immersion)} />
        <Time
          label="Durée"
          value={`${durationMin}\u00A0min`}
          spoken={spokenDuration(durationMin)}
        />
        <Time label="Sortie" value={exit} spoken={spokenTime(exit)} />
      </View>
      <TimeBar share={stopShare(safetyStop, durationMin)} />
      <FactRows facts={runFacts(dive)} />
    </DetailCard>
  );
}

function Time({ label, value, spoken }: { label: string; value: string; spoken: string }) {
  return (
    <View accessible accessibilityLabel={`${label}, ${spoken}`}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.time}>{value}</Text>
    </View>
  );
}

/** The dive as a bar, ending with its safety stop. Decorative: the lines around it say it all. */
function TimeBar({ share }: { share: number | null }) {
  const dive = { flex: 1 - (share ?? 0) };
  const stop = { flex: share ?? 0 };
  return (
    <View
      style={styles.bar}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.dive, dive]} />
      {share !== null ? <View style={[styles.stop, stop]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  times: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: theme.space[4],
    rowGap: theme.space[2],
  },
  label: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
  },
  time: {
    ...nativeTextVariant('metric'),
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
  bar: {
    flexDirection: 'row',
    gap: theme.size.avatarRing,
    overflow: 'hidden',
    borderRadius: theme.radius.pill,
  },
  dive: {
    minHeight: theme.size.timeBar,
    backgroundColor: theme.color.surface3,
  },
  stop: {
    minHeight: theme.size.timeBar,
    backgroundColor: theme.color.success,
  },
});
