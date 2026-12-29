import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import { announce } from '@/shared/lib/announce';
import { nativeTextVariant, theme } from '@/theme/theme';

const receivedText = (count: number) =>
  `${count} ${count > 1 ? 'plongées reçues' : 'plongée reçue'}`;

/** Share of the track the moving bar covers. */
const BAR_SHARE = 0.36;
const SKELETON_CARDS = ['first', 'second', 'third'];

/** A bar without a percentage: the API gives no total. Still when « Réduire les animations » is on. */
function IndeterminateBar() {
  const [progress] = useState(() => new Animated.Value(0.5));
  const [trackWidth, setTrackWidth] = useState(0);

  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((isReduced) => {
      if (!active || isReduced) return;
      progress.setValue(0);
      loop = Animated.loop(
        Animated.timing(progress, {
          toValue: 1,
          duration: 4 * theme.motion.duration.slow,
          easing: theme.motion.easing.std,
          useNativeDriver: true,
        }),
      );
      loop.start();
    });
    return () => {
      active = false;
      loop?.stop();
    };
  }, [progress]);

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-BAR_SHARE * trackWidth, trackWidth],
  });
  // An animated value: it cannot live in a `StyleSheet`.
  const position = { transform: [{ translateX }] };
  return (
    <View
      style={styles.track}
      onLayout={(event: LayoutChangeEvent) => setTrackWidth(event.nativeEvent.layout.width)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[styles.bar, position]} />
    </View>
  );
}

interface FirstDownloadProps {
  receivedDives: number;
  /** This screen is the one in front. */
  isSpoken: boolean;
}

/** Screen 15: the log is shown only once downloaded whole. */
export function FirstDownload({ receivedDives, isSpoken }: FirstDownloadProps) {
  const received = receivedText(receivedDives);
  const spoken = `Téléchargement de ton carnet, ${received}`;
  const announced = useRef<string | null>(null);

  // One step per page received; Android reads them through the live region.
  useEffect(() => {
    if (!isSpoken || announced.current === spoken) return;
    announced.current = spoken;
    announce(spoken);
  }, [spoken, isSpoken]);

  return (
    <View style={styles.screen}>
      <View
        style={styles.card}
        accessible
        accessibilityLabel={spoken}
        accessibilityHint="Une seule fois sur ce téléphone. Ensuite, tu lis ton carnet sans réseau."
        accessibilityLiveRegion="polite"
      >
        <View style={styles.texts}>
          <Text style={styles.title}>Téléchargement de ton carnet…</Text>
          <Text style={styles.count}>{received}</Text>
        </View>
        <IndeterminateBar />
        <Text style={styles.hint}>
          Une seule fois sur ce téléphone. Ensuite, tu lis ton carnet sans réseau.
        </Text>
      </View>
      <View
        style={styles.skeletons}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={styles.monthSkeleton} />
        {SKELETON_CARDS.map((card) => (
          <View key={card} style={styles.card}>
            <View style={[styles.line, styles.shortLine]} />
            <View style={[styles.line, styles.longLine]} />
            <View style={[styles.line, styles.middleLine]} />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    gap: theme.space[6],
    paddingTop: theme.space[4],
  },
  card: {
    gap: theme.space[3],
    padding: theme.space[4],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface1,
  },
  texts: {
    gap: theme.space[1],
  },
  title: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  count: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
  hint: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
  },
  track: {
    height: theme.size.progressBar,
    overflow: 'hidden',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface3,
  },
  bar: {
    width: `${BAR_SHARE * 100}%`,
    height: '100%',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.accent,
  },
  skeletons: {
    gap: theme.space[3],
  },
  monthSkeleton: {
    width: '32%',
    height: theme.space[4],
    borderRadius: theme.radius.sm,
    backgroundColor: theme.color.surface1,
  },
  line: {
    height: theme.space[4],
    borderRadius: theme.radius.sm,
    backgroundColor: theme.color.surface2,
  },
  shortLine: { width: '38%' },
  middleLine: { width: '44%' },
  longLine: { width: '66%' },
});
