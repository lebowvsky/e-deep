// What the pickers of the form share: a search, its rows, the action of a creation.
import { useEffect, type ComponentRef, type ReactNode, type Ref, type RefObject } from 'react';
import {
  AccessibilityInfo,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type TextInput,
} from 'react-native';

import { useIsLargeText } from '@/shared/lib/useIsLargeText';
import { Icon, type IconName } from '@/shared/ui/Icon';
import { IconButton } from '@/shared/ui/IconButton';
import { NamedTextInput } from '@/shared/ui/NamedTextInput';
import { nativeTextVariant, theme } from '@/theme/theme';

/** Android opens no keyboard for a window that does not have the focus yet, even once shown. */
export const KEYBOARD_DELAY_MS = 150;

/**
 * The focus of a step opened from the search. Not `autoFocus`: on Android, the search leaving the
 * screen closes the keyboard, which takes the focus back from any field that got it meanwhile.
 */
export function useFirstFocus(input: RefObject<ComponentRef<typeof TextInput> | null>) {
  useEffect(() => {
    const focus = () => input.current?.focus();
    if (Platform.OS !== 'android' || !Keyboard.isVisible()) {
      focus();
      return undefined;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const closing = Keyboard.addListener('keyboardDidHide', () => {
      closing.remove();
      timer = setTimeout(focus, KEYBOARD_DELAY_MS);
    });
    return () => {
      closing.remove();
      clearTimeout(timer);
    };
  }, [input]);
}

/** After the focus moves to the field, whose name does not hold the error yet; there already, it says nothing. */
export const announceError = (message: string) =>
  AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });

interface PickerSearchProps {
  inputRef: Ref<ComponentRef<typeof TextInput>>;
  label: string;
  placeholder: string;
  maxLength: number;
  query: string;
  onQuery: (query: string) => void;
}

export function PickerSearch({
  inputRef,
  label,
  placeholder,
  maxLength,
  query,
  onQuery,
}: PickerSearchProps) {
  return (
    <View style={styles.search}>
      <Icon name="search" size={theme.iconSize.xl} />
      <NamedTextInput
        ref={inputRef}
        name={label}
        value={query}
        onChangeText={onQuery}
        placeholder={placeholder}
        placeholderTextColor={theme.color.textLow}
        cursorColor={theme.color.accent}
        selectionColor={theme.color.accent}
        keyboardAppearance="dark"
        autoCorrect={false}
        maxLength={maxLength}
        returnKeyType="search"
        style={styles.searchInput}
      />
      {query === '' ? null : (
        <IconButton icon="close" label="Effacer la recherche" onPress={() => onQuery('')} />
      )}
    </View>
  );
}

interface PickerRowProps {
  leading: ReactNode;
  spoken: string;
  title: ReactNode;
  detail: string | null;
  aside?: ReactNode;
  /** Chosen already: said, and does nothing. */
  isDisabled?: boolean;
  onPress: () => void;
}

export function PickerRow({
  leading,
  spoken,
  title,
  detail,
  aside,
  isDisabled = false,
  onPress,
}: PickerRowProps) {
  // Beside the texts, it would leave them too narrow: words cut in two.
  const isAsideBelow = useIsLargeText();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      android_ripple={RIPPLE}
      style={styles.row}
      onPress={onPress}
    >
      {leading}
      <View style={styles.rowTexts}>
        {title}
        {detail === null ? null : <Text style={styles.rowDetail}>{detail}</Text>}
        {isAsideBelow ? aside : null}
      </View>
      {isAsideBelow ? null : aside}
    </Pressable>
  );
}

export function PickerIcon({ name }: { name: IconName }) {
  return (
    <View style={styles.rowIcon}>
      <Icon name={name} size={theme.iconSize.lg} color={theme.color.textHigh} />
    </View>
  );
}

/** « Créer », at the end of the header of the sheet: under the title when both do not fit. */
export function SheetAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <View style={styles.actionArea}>
      <Pressable
        accessibilityRole="button"
        android_ripple={RIPPLE}
        style={styles.action}
        onPress={onPress}
      >
        <Text style={styles.actionLabel}>{label}</Text>
      </Pressable>
    </View>
  );
}

const RIPPLE = { color: theme.ripple };

export const pickerStyles = StyleSheet.create({
  list: {
    paddingTop: theme.space[4],
    paddingBottom: theme.space[7],
    paddingHorizontal: theme.space[5],
  },
  listTitle: {
    ...nativeTextVariant('label'),
    color: theme.color.textMed,
  },
  rowTitle: {
    ...nativeTextVariant('body'),
    color: theme.color.textHigh,
  },
  rowAside: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
});

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
    minHeight: theme.size.search,
    marginTop: theme.space[2],
    marginHorizontal: theme.space[5],
    paddingLeft: theme.tilePad,
    borderRadius: theme.radius.pill,
    outlineWidth: theme.size.avatarRing,
    outlineColor: theme.color.textHigh,
    backgroundColor: theme.color.surface1,
  },
  searchInput: {
    ...nativeTextVariant('body'),
    lineHeight: undefined,
    flex: 1,
    minHeight: theme.size.search,
    color: theme.color.textHigh,
  },
  row: {
    minHeight: theme.size.cellTwoLines,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    paddingVertical: theme.space[2],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.color.lineStrong,
  },
  rowIcon: {
    width: theme.size.avatarLg,
    height: theme.size.avatarLg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface3,
  },
  rowTexts: {
    flex: 1,
  },
  rowDetail: {
    ...nativeTextVariant('caption'),
    color: theme.color.textMed,
  },
  actionArea: {
    flexGrow: 1,
    alignItems: 'flex-end',
    // Closer to the title than the header puts it: « Nouveau plongeur » fits beside it at 393 pt.
    marginLeft: -theme.space[3],
  },
  action: {
    minHeight: theme.hitTarget,
    justifyContent: 'center',
    paddingHorizontal: theme.space[5],
    borderRadius: theme.radius.pill,
    overflow: 'hidden',
    backgroundColor: theme.color.accent,
  },
  actionLabel: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.accentInk,
  },
});
