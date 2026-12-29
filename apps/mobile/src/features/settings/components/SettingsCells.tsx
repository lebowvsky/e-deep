import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { busyState } from '@/shared/lib/busyState';
import { Icon, type IconName } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

/** A titled group of cells. */
export function Section({
  title,
  help,
  children,
}: {
  title: string;
  /** Under the group. */
  help?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.group}>{children}</View>
      {help === undefined ? null : <Text style={styles.help}>{help}</Text>}
    </View>
  );
}

interface ActionCellProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  isBusy?: boolean;
  isDisabled?: boolean;
  /** A line under it: another cell follows. */
  isSeparated?: boolean;
  /** Leads to something that cannot be undone. */
  isDanger?: boolean;
}

export function ActionCell({
  icon,
  label,
  onPress,
  isBusy = false,
  isDisabled = false,
  isSeparated = false,
  isDanger = false,
}: ActionCellProps) {
  const isOff = isBusy || isDisabled;
  return (
    <Pressable
      accessibilityRole="button"
      {...busyState(isBusy, isOff)}
      disabled={isOff}
      android_ripple={RIPPLE}
      onPress={onPress}
      style={({ pressed }) => [
        cellStyles.cell,
        isSeparated && cellStyles.separated,
        pressed && cellStyles.pressed,
      ]}
    >
      {isBusy ? (
        <ActivityIndicator color={theme.color.textMed} />
      ) : (
        <Icon
          name={icon}
          size={theme.iconSize.xxl}
          color={isDanger ? theme.color.danger : theme.color.textMed}
        />
      )}
      <Text style={[cellStyles.label, isDanger && styles.danger]}>{label}</Text>
    </Pressable>
  );
}

export const RIPPLE = { color: theme.ripple } as const;

/** Shared by the cells of the screen. */
export const cellStyles = StyleSheet.create({
  cell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    minHeight: theme.size.cell,
    paddingVertical: theme.space[3],
    paddingHorizontal: theme.space[4],
  },
  twoLines: { minHeight: theme.size.cellTwoLines },
  separated: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.color.line,
  },
  pressed: { backgroundColor: theme.color.surface2 },
  label: {
    ...nativeTextVariant('body'),
    flexShrink: 1,
    color: theme.color.textHigh,
  },
});

const styles = StyleSheet.create({
  section: { gap: theme.space[2] },
  sectionTitle: {
    ...nativeTextVariant('label'),
    color: theme.color.textMed,
    paddingHorizontal: theme.space[1],
  },
  group: {
    overflow: 'hidden',
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface1,
  },
  danger: { color: theme.color.danger },
  help: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
    paddingHorizontal: theme.space[1],
  },
});
