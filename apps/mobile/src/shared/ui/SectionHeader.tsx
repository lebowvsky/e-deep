import { StyleSheet, Text, View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

interface SectionHeaderProps {
  title: string;
  /** What the section adds up to: « 2 plongées · 1 h 40 ». */
  total: string;
  /** Both, in whole words. */
  spoken: string;
}

/** The title of a group in a list, read as a heading. */
export function SectionHeader({ title, total, spoken }: SectionHeaderProps) {
  return (
    <View style={styles.header} accessible accessibilityRole="header" accessibilityLabel={spoken}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.total}>{total}</Text>
    </View>
  );
}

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
  title: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  total: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
    fontVariant: ['tabular-nums'],
  },
});
