import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

interface KeyboardBarProps {
  /** Left out on the first field. */
  onPrevious?: (() => void) | undefined;
  /** Left out on the last one. */
  onNext?: (() => void) | undefined;
  /** Only for a number that may be negative: the number pad of iOS has no minus sign. */
  onSwitchSign?: (() => void) | undefined;
  onDone: () => void;
}

/** Over the keyboard (screen 31): the number pads have no key to move on. */
export function KeyboardBar({ onPrevious, onNext, onSwitchSign, onDone }: KeyboardBarProps) {
  return (
    <View style={styles.bar}>
      <BarButton icon="up" label="Précédent" spoken="Champ précédent" onPress={onPrevious} />
      <BarButton icon="down" label="Suivant" spoken="Champ suivant" onPress={onNext} />
      {onSwitchSign === undefined ? null : (
        <BarButton label="±" spoken="Changer de signe" onPress={onSwitchSign} />
      )}
      <View style={styles.space} />
      <BarButton label="OK" spoken="OK, fermer le clavier" onPress={onDone} />
    </View>
  );
}

interface BarButtonProps {
  icon?: IconName;
  label: string;
  spoken: string;
  onPress: (() => void) | undefined;
}

function BarButton({ icon, label, spoken, onPress }: BarButtonProps) {
  const isDisabled = onPress === undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      android_ripple={RIPPLE}
      style={[styles.button, isDisabled && styles.disabled]}
      onPress={onPress}
    >
      {icon === undefined ? null : (
        <Icon name={icon} size={theme.iconSize.xl} color={theme.color.textHigh} />
      )}
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const RIPPLE = { color: theme.ripple };

const styles = StyleSheet.create({
  bar: {
    minHeight: theme.size.keyboardBar,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    paddingHorizontal: theme.space[2],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.lineStrong,
    backgroundColor: theme.color.surface2,
  },
  space: {
    flex: 1,
  },
  button: {
    minWidth: theme.hitTarget,
    minHeight: theme.hitTarget,
    flexDirection: 'row',
    gap: theme.space[1],
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space[2],
  },
  label: {
    ...nativeTextVariant('label'),
    color: theme.color.textHigh,
  },
  disabled: {
    opacity: theme.opacity.disabled,
  },
});
