import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

import { Icon } from './Icon';

interface ChipProps {
  label: string;
  /** What the screen readers say instead of the label: whole words. */
  spoken?: string;
  onPress: () => void;
  /** A choice: said, and drawn with a check mark. Leave out for a chip that opens something. */
  selected?: boolean;
  /** The accent look without a choice: the filters button while a filter applies. */
  active?: boolean;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** On a sheet (`surface2`), a chip is one step lighter. */
  onSheet?: boolean;
  /** On a card (`surface1`), so is it. */
  onSurface?: boolean;
}

/** A chip of 36 pt / 32 dp, its touch target widened to the minimum of the platform. */
export function Chip({
  label,
  spoken = label,
  onPress,
  selected,
  active = false,
  leading,
  trailing,
  onSheet = false,
  onSurface = false,
}: ChipProps) {
  const isAccent = active || selected === true;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={selected === undefined ? undefined : { selected }}
      hitSlop={CHIP_HIT_SLOP}
      android_ripple={RIPPLE}
      onPress={onPress}
      style={({ pressed }) => [
        chipStyles.chip,
        onSurface && styles.onSurface,
        onSheet && styles.onSheet,
        isAccent && styles.accent,
        pressed && Platform.OS === 'ios' && styles.pressed,
      ]}
    >
      {leading ?? (selected === true ? <Icon name="check" color={theme.color.accent} /> : null)}
      <Text
        style={[
          chipStyles.label,
          (onSheet || onSurface) && styles.onSheetLabel,
          isAccent && styles.accentLabel,
        ]}
      >
        {label}
      </Text>
      {trailing}
    </Pressable>
  );
}

interface RemovableChipProps {
  label: string;
  /** « Retirer le filtre Région : Bretagne » */
  removeLabel: string;
  onRemove: () => void;
}

/** An applied value: the whole chip removes it. */
export function RemovableChip({ label, removeLabel, onRemove }: RemovableChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={removeLabel}
      hitSlop={CHIP_HIT_SLOP}
      android_ripple={RIPPLE}
      onPress={onRemove}
      style={({ pressed }) => [
        chipStyles.chip,
        styles.removable,
        pressed && Platform.OS === 'ios' && styles.pressed,
      ]}
    >
      <Text style={[chipStyles.label, styles.onSheetLabel]}>{label}</Text>
      <Icon name="close" size={theme.iconSize.sm} />
    </Pressable>
  );
}

/** Chips on as many lines as they need, far enough apart for their touch targets. */
export function ChipGroup({ children }: { children: ReactNode }) {
  return <View style={chipStyles.group}>{children}</View>;
}

const MARGIN = (theme.hitTarget - theme.size.chip) / 2;
const CHIP_HIT_SLOP = { top: MARGIN, bottom: MARGIN };
const RIPPLE = { color: theme.ripple };

const chipStyles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
    minHeight: theme.size.chip,
    maxWidth: '100%',
    paddingVertical: theme.space[1],
    paddingHorizontal: theme.tilePad,
    // Material chips are rounded rectangles, those of iOS are pills.
    borderRadius: Platform.OS === 'android' ? theme.radius.md : theme.radius.pill,
    overflow: 'hidden',
    backgroundColor: theme.color.surface1,
  },
  label: {
    ...nativeTextVariant('label'),
    flexShrink: 1,
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
  group: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: theme.space[2],
    rowGap: 2 * MARGIN,
    paddingVertical: MARGIN,
  },
});

const styles = StyleSheet.create({
  onSurface: { backgroundColor: theme.color.surface2 },
  onSheet: { backgroundColor: theme.color.surface3 },
  onSheetLabel: { color: theme.color.textHigh },
  accent: { backgroundColor: theme.color.accentSoft },
  accentLabel: { color: theme.color.accent },
  removable: { backgroundColor: theme.color.surface2 },
  pressed: { opacity: theme.pressedOpacity },
});
