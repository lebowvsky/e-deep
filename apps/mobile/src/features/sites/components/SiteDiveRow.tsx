import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { detailStyles } from '@/features/dives/components/detail/DetailCard';
import type { LogbookDive } from '@/features/dives/toLoggedDive';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import { siteDiveText } from '../siteText';

interface SiteDiveRowProps {
  dive: LogbookDive;
  /** Of the whole log: in the accent colour. */
  isDeepest: boolean;
  isFirst: boolean;
  onOpen: (id: string) => void;
}

/** A dive of a site, on its page and in its preview. */
export function SiteDiveRow({ dive, isDeepest, isFirst, onOpen }: SiteDiveRowProps) {
  const { day, number, depth, duration, spoken } = siteDiveText(dive);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      android_ripple={RIPPLE}
      onPress={() => onOpen(dive.id)}
      style={({ pressed }) => [
        styles.dive,
        !isFirst && detailStyles.separated,
        pressed && Platform.OS === 'ios' && styles.pressed,
      ]}
    >
      <View style={styles.diveTexts}>
        <Text style={styles.day}>{day}</Text>
        <Text style={styles.small}>{number}</Text>
      </View>
      <View style={styles.diveFigures}>
        <Text style={[styles.depth, isDeepest && styles.deepest]}>{depth}</Text>
        <Text style={styles.small}>{duration}</Text>
      </View>
      <Icon name="open" color={theme.color.textLow} />
    </Pressable>
  );
}

const RIPPLE = { color: theme.ripple };

const styles = StyleSheet.create({
  dive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    minHeight: theme.hitTarget,
    paddingVertical: theme.space[2],
  },
  pressed: {
    opacity: theme.pressedOpacity,
  },
  diveTexts: {
    flex: 1,
  },
  diveFigures: {
    alignItems: 'flex-end',
  },
  day: {
    ...nativeTextVariant('body'),
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
  depth: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
  deepest: {
    color: theme.color.accent,
  },
  small: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
    fontVariant: ['tabular-nums'],
  },
});
