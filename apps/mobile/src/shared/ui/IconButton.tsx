import { Platform, Pressable, StyleSheet } from 'react-native';

import { theme } from '@/theme/theme';

import { Icon, type IconName } from './Icon';

interface IconButtonProps {
  icon: IconName;
  label: string;
  /** On a disc: the buttons of iOS beside a title. */
  isRound?: boolean;
  /** On a sheet (`surface2`), the disc is one step lighter. */
  onSheet?: boolean;
  /** Over a map: it must stand out. */
  isBright?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

/** An icon alone, its `label` as its accessible name. */
export function IconButton({
  icon,
  label,
  isRound = false,
  onSheet = false,
  isBright = false,
  disabled = false,
  onPress,
}: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      // iOS: an icon keeps its size with an enlarged text, a long press shows it large.
      accessibilityShowsLargeContentViewer
      accessibilityLargeContentTitle={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      android_ripple={RIPPLE}
      style={[
        styles.button,
        isRound && styles.round,
        isRound && onSheet && styles.onSheet,
        disabled && styles.disabled,
      ]}
      onPress={onPress}
    >
      <Icon
        name={icon}
        size={Platform.OS === 'ios' ? theme.iconSize.xl : theme.icon.button}
        color={onSheet || isBright ? theme.color.textHigh : theme.color.textMed}
      />
    </Pressable>
  );
}

const RIPPLE = { color: theme.ripple, borderless: true };

const styles = StyleSheet.create({
  button: {
    minWidth: theme.size.iconButton,
    minHeight: theme.size.iconButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  round: {
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface2,
  },
  onSheet: {
    backgroundColor: theme.color.surface3,
  },
  disabled: {
    opacity: theme.opacity.disabled,
  },
});
