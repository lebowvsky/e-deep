import { formatDiveCount } from '@e-deep/client/format';
import { memo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useIsLargeText } from '@/shared/lib/useIsLargeText';
import { HighlightedText } from '@/shared/ui/HighlightedText';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { LocalSite } from '../localSites';
import { NO_POSITION, spokenSite } from '../siteText';

interface SiteRowProps {
  site: LocalSite;
  /** What to say of its place, given what is above it. */
  place: string | null;
  /** The searched words, to stand out in the name and the place. */
  search: string;
  isFirst: boolean;
  isLast: boolean;
  onOpen: (id: string) => void;
}

/** A site of the list, read as one element: it opens its page. The rows of a region form a card. */
export const SiteRow = memo(function SiteRow({
  site,
  place,
  search,
  isFirst,
  isLast,
  onOpen,
}: SiteRowProps) {
  // Below the name in enlarged text, which it would squeeze.
  const isLargeText = useIsLargeText();
  const count = <Text style={styles.count}>{formatDiveCount(site.diveCount)}</Text>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spokenSite(site, place)}
      android_ripple={RIPPLE}
      onPress={() => onOpen(site.id)}
      style={({ pressed }) => [
        styles.row,
        isFirst ? styles.first : styles.separated,
        isLast && styles.last,
        pressed && Platform.OS === 'ios' && styles.pressed,
      ]}
    >
      <View style={styles.texts}>
        <HighlightedText style={styles.name} text={site.name} query={search} />
        {site.position === null ? (
          <View style={styles.noPosition}>
            <Icon name="noPosition" />
            <Text style={styles.noPositionLabel}>{NO_POSITION}</Text>
          </View>
        ) : place === null ? null : (
          <HighlightedText style={styles.place} text={place} query={search} />
        )}
        {isLargeText ? count : null}
      </View>
      {isLargeText ? null : count}
      <Icon name="open" color={theme.color.textLow} />
    </Pressable>
  );
});

const RIPPLE = { color: theme.ripple };

const styles = StyleSheet.create({
  row: {
    // The ripple follows the corners.
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    minHeight: theme.hitTarget,
    paddingVertical: theme.space[3],
    paddingHorizontal: theme.space[4],
    backgroundColor: theme.color.surface1,
  },
  first: {
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
  },
  last: {
    marginBottom: theme.space[4],
    borderBottomLeftRadius: theme.radius.lg,
    borderBottomRightRadius: theme.radius.lg,
  },
  separated: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.lineStrong,
  },
  pressed: {
    backgroundColor: theme.color.surface2,
  },
  texts: {
    flex: 1,
  },
  name: {
    ...nativeTextVariant('body'),
    color: theme.color.textHigh,
  },
  place: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
  },
  noPosition: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[1],
  },
  noPositionLabel: {
    ...nativeTextVariant('caption'),
    flexShrink: 1,
    color: theme.color.textMed,
  },
  count: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
});
