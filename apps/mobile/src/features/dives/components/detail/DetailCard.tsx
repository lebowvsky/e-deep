import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

import type { Fact } from '../../detailText';

/** A section of the dive, its title read as a heading. */
export function DetailCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** « Label … value » lines; the value goes under its label when they do not fit side by side. */
export function FactRows({ facts }: { facts: readonly Fact[] }) {
  return (
    <View>
      {facts.map(({ label, value, note, spoken, isMissing }, index) => (
        <View
          key={label}
          style={[styles.row, index > 0 && detailStyles.separated]}
          accessible
          accessibilityLabel={spoken}
        >
          <Text style={styles.label}>{label}</Text>
          <View style={styles.values}>
            <Text style={[styles.value, isMissing === true && styles.missing]}>{value}</Text>
            {note !== undefined ? <Text style={styles.note}>{note}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

/** Shared by the lists of the cards. */
export const detailStyles = StyleSheet.create({
  separated: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.lineStrong,
  },
});

const styles = StyleSheet.create({
  card: {
    gap: theme.space[2],
    padding: theme.space[4],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface1,
  },
  title: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: theme.space[4],
    minHeight: theme.size.rowLabelValue,
    paddingVertical: theme.space[2],
  },
  label: {
    ...nativeTextVariant('body'),
    color: theme.color.textMed,
  },
  values: {
    flexShrink: 1,
    alignItems: 'flex-end',
  },
  value: {
    ...nativeTextVariant('body'),
    color: theme.color.textHigh,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  missing: {
    color: theme.color.textLow,
  },
  note: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
    textAlign: 'right',
  },
});
