import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

const PLACEHOLDER = 'Site, plongeur, note…';
const isIos = Platform.OS === 'ios';

/** The search as it rests in the log (screen 10): opens the bar that takes the place of the header. */
export function SearchField({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="search"
      accessibilityLabel="Rechercher : site, plongeur, note"
      style={[styles.field, styles.resting]}
      onPress={onPress}
    >
      <Icon name="search" size={theme.iconSize.xl} />
      <Text style={styles.placeholder}>{PLACEHOLDER}</Text>
    </Pressable>
  );
}

interface SearchBarProps {
  value: string;
  onChange: (text: string) => void;
  onClose: () => void;
}

/**
 * The search in progress (screen 11), in place of the header. Not the search bar of the system: on
 * Android it opens again by itself when the header changes, on iOS it folds the large title.
 */
export function SearchBar({ value, onChange, onClose }: SearchBarProps) {
  const isFocused = useIsFocused();
  useEffect(() => {
    // Android: back leaves the search, not the app; from another tab, it is not for the search.
    if (!isFocused) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [isFocused, onClose]);

  const close = (
    <IconButton
      icon={isIos ? 'close' : 'back'}
      label="Fermer la recherche"
      isRound={isIos}
      onPress={onClose}
    />
  );
  return (
    <SafeAreaView edges={TOP} style={styles.bar}>
      <View style={styles.row}>
        {isIos ? null : close}
        <View style={isIos ? [styles.field, styles.focused] : styles.plainField}>
          {isIos ? <Icon name="search" size={theme.iconSize.xl} /> : null}
          <TextInput
            autoFocus
            accessibilityLabel="Rechercher"
            value={value}
            onChangeText={onChange}
            placeholder={PLACEHOLDER}
            placeholderTextColor={theme.color.textLow}
            cursorColor={theme.color.accent}
            selectionColor={theme.color.accent}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            style={styles.input}
          />
          {value !== '' ? (
            <IconButton icon="close" label="Effacer la recherche" onPress={() => onChange('')} />
          ) : null}
        </View>
        {isIos ? close : null}
      </View>
    </SafeAreaView>
  );
}

interface IconButtonProps {
  icon: IconName;
  label: string;
  isRound?: boolean;
  onPress: () => void;
}

function IconButton({ icon, label, isRound = false, onPress }: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      android_ripple={RIPPLE}
      style={[styles.button, isRound && styles.round]}
      onPress={onPress}
    >
      <Icon name={icon} size={isIos ? theme.iconSize.xl : theme.icon.button} />
    </Pressable>
  );
}

const TOP = ['top'] as const;
const RIPPLE = { color: theme.ripple, borderless: true };

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
    minHeight: theme.size.search,
    paddingLeft: theme.tilePad,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface1,
  },
  resting: {
    marginVertical: theme.space[1],
    paddingRight: theme.tilePad,
  },
  placeholder: {
    ...nativeTextVariant('body'),
    flexShrink: 1,
    color: theme.color.textLow,
  },
  bar: {
    backgroundColor: theme.color.abyss,
    ...(isIos
      ? undefined
      : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.color.lineStrong }),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
    minHeight: theme.size.search,
    paddingVertical: isIos ? theme.space[1] : undefined,
    paddingHorizontal: isIos ? theme.space[4] : theme.space[2],
  },
  focused: {
    flex: 1,
    outlineWidth: theme.size.avatarRing,
    outlineColor: theme.color.textHigh,
  },
  plainField: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    ...nativeTextVariant('body'),
    // The line height of the scale moves the text of a one-line field off its centre.
    lineHeight: undefined,
    flex: 1,
    minHeight: theme.size.search,
    color: theme.color.textHigh,
  },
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
});
