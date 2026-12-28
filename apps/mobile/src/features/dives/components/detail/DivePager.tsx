import type { DiveNeighbour, DiveNeighbours } from '@e-deep/client/dives';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useIsLargeText } from '@/shared/lib/useIsLargeText';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

type Direction = 'previous' | 'next';

const SPOKEN = { previous: 'Plongée précédente', next: 'Plongée suivante' } as const;
const SHORT = { previous: 'Précédente', next: 'Suivante' } as const;

interface DivePagerProps extends DiveNeighbours {
  onOpen: (id: string) => void;
}

/** The dives just before and after this one in the log. */
export function DivePager({ previous, next, onOpen }: DivePagerProps) {
  const isLargeText = useIsLargeText();
  return (
    <View style={[styles.pager, !isLargeText && styles.row]}>
      <Neighbour direction="previous" neighbour={previous} onOpen={onOpen} isHalf={!isLargeText} />
      <Neighbour direction="next" neighbour={next} onOpen={onOpen} isHalf={!isLargeText} />
    </View>
  );
}

interface NeighbourProps {
  direction: Direction;
  neighbour: DiveNeighbour | null;
  /** Beside the other one. */
  isHalf: boolean;
  onOpen: (id: string) => void;
}

function Neighbour({ direction, neighbour, isHalf, onOpen }: NeighbourProps) {
  const isNext = direction === 'next';
  const isNone = neighbour === null;
  const chevron = <Icon name={isNext ? 'open' : 'previous'} color={theme.color.textLow} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        isNone
          ? `${SPOKEN[direction]}, aucune`
          : `${SPOKEN[direction]}, ${neighbour.number}, ${neighbour.siteName}`
      }
      accessibilityState={isNone ? DISABLED : undefined}
      disabled={isNone}
      android_ripple={RIPPLE}
      onPress={isNone ? undefined : () => onOpen(neighbour.id)}
      style={({ pressed }) => [
        styles.tile,
        isHalf && styles.half,
        isNext && styles.next,
        pressed && Platform.OS === 'ios' && styles.pressed,
      ]}
    >
      <View style={styles.head}>
        {isNext ? null : chevron}
        <Text style={styles.number}>{isNone ? SHORT[direction] : `n° ${neighbour.number}`}</Text>
        {isNext ? chevron : null}
      </View>
      <Text style={[styles.site, isNext && styles.siteNext, isNone && styles.none]}>
        {isNone ? 'Aucune' : neighbour.siteName}
      </Text>
    </Pressable>
  );
}

const DISABLED = { disabled: true };
const RIPPLE = { color: theme.ripple };

const styles = StyleSheet.create({
  pager: {
    gap: theme.space[3],
  },
  row: {
    flexDirection: 'row',
  },
  half: {
    flex: 1,
  },
  tile: {
    // The ripple follows the corners.
    overflow: 'hidden',
    minHeight: theme.hitTarget,
    gap: theme.space[1],
    padding: theme.space[3],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.lineStrong,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface0,
  },
  next: {
    alignItems: 'flex-end',
  },
  pressed: {
    backgroundColor: theme.color.surface1,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
  },
  number: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
    fontVariant: ['tabular-nums'],
  },
  site: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textHigh,
  },
  siteNext: {
    textAlign: 'right',
  },
  none: {
    color: theme.color.textLow,
  },
});
