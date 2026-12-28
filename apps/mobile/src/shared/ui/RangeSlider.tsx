import { useRef, type ComponentRef } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
} from 'react-native';

import { theme } from '@/theme/theme';

type Range = readonly [low: number, high: number];

interface RangeSliderProps {
  min: number;
  max: number;
  /** Values are multiples of it; the two bounds stay one step apart. */
  step: number;
  value: Range;
  onChange: (value: Range) => void;
  /** Accessible names of the two thumbs. */
  labels: readonly [low: string, high: string];
  spokenValue: (value: number) => string;
}

/**
 * Two bounds on one track. A touch takes the nearest thumb; for the screen readers each thumb is
 * adjustable on its own.
 */
export function RangeSlider({
  min,
  max,
  step,
  value,
  onChange,
  labels,
  spokenValue,
}: RangeSliderProps) {
  const track = useRef<ComponentRef<typeof View>>(null);
  /** Where the track is on the window: the touches are given in its coordinates. */
  const frame = useRef({ x: 0, width: 0 });
  const thumb = useRef<0 | 1>(0);
  const [low, high] = value;

  function move(index: 0 | 1, target: number): void {
    const next = Math.round(target / step) * step;
    const bounded =
      index === 0
        ? Math.min(Math.max(next, min), high - step)
        : Math.max(Math.min(next, max), low + step);
    if (bounded === value[index]) return;
    onChange(index === 0 ? [bounded, high] : [low, bounded]);
  }

  function valueAt({ nativeEvent }: GestureResponderEvent): number {
    const { x, width } = frame.current;
    return width === 0 ? min : min + ((nativeEvent.pageX - x) / width) * (max - min);
  }

  function onGrant(event: GestureResponderEvent): void {
    const target = valueAt(event);
    thumb.current = Math.abs(target - low) <= Math.abs(target - high) ? 0 : 1;
    move(thumb.current, target);
  }

  const ratio = (bound: number): `${number}%` => `${((bound - min) / (max - min)) * 100}%`;
  const positions = [{ left: ratio(low) }, { left: ratio(high) }] as const;
  const between = { left: ratio(low), width: ratio(min + high - low) };

  const renderThumb = (index: 0 | 1) => (
    <View
      style={[styles.thumb, positions[index]]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={labels[index]}
      accessibilityValue={{ text: spokenValue(value[index]) }}
      accessibilityActions={ADJUST_ACTIONS}
      onAccessibilityAction={({ nativeEvent }: AccessibilityActionEvent) =>
        move(index, value[index] + (nativeEvent.actionName === 'increment' ? step : -step))
      }
    >
      <View style={styles.knob} />
    </View>
  );

  return (
    <View
      testID="range-slider"
      style={styles.slider}
      onStartShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={onGrant}
      onResponderMove={(event) => move(thumb.current, valueAt(event))}
    >
      <View
        ref={track}
        style={styles.track}
        onLayout={() =>
          track.current?.measureInWindow((x, _y, width) => {
            frame.current = { x, width };
          })
        }
      >
        <View style={styles.rail} />
        <View style={[styles.rail, styles.range, between]} />
        {renderThumb(0)}
        {renderThumb(1)}
      </View>
    </View>
  );
}

const ADJUST_ACTIONS = [{ name: 'increment' }, { name: 'decrement' }] as const;

// The iOS thumb is a wide pill on a thin rail; that of Material a bar across a thick one.
const isAndroid = Platform.OS === 'android';
const RAIL = isAndroid ? theme.space[4] : theme.size.progressBar;
const KNOB = isAndroid
  ? { width: theme.space[1], height: theme.hitTarget }
  : { width: theme.space[8], height: theme.space[6] };

const styles = StyleSheet.create({
  slider: {
    minHeight: theme.hitTarget,
    justifyContent: 'center',
    // Half a thumb: at the ends of the scale, it stays inside.
    paddingHorizontal: theme.hitTarget / 2,
  },
  track: {
    height: theme.hitTarget,
    justifyContent: 'center',
  },
  rail: {
    height: RAIL,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface3,
  },
  range: {
    position: 'absolute',
    backgroundColor: theme.color.accent,
  },
  thumb: {
    position: 'absolute',
    width: theme.hitTarget,
    height: theme.hitTarget,
    marginLeft: -theme.hitTarget / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  knob: {
    ...KNOB,
    borderRadius: theme.radius.pill,
    backgroundColor: isAndroid ? theme.color.accent : theme.color.textHigh,
  },
});
