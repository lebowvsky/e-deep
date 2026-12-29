import { useState, type ReactNode } from 'react';
import {
  ActionSheetIOS,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { nativeTextVariant, theme } from '@/theme/theme';

import { Icon } from './Icon';

interface ChoiceMenuItem {
  label: string;
  selected: boolean;
  onChoose: () => void;
}

interface ChoiceMenuRequest {
  title: string;
  items: readonly ChoiceMenuItem[];
  /** Once it is closed, with or without a choice. */
  onClose?: () => void;
}

const CANCEL = 'Annuler';

/**
 * One choice in a list too long for segments: the action sheet of the system on iOS, a dialog with
 * the choices on Android, where the system has none. Draw `menu` in the screen.
 */
export function useChoiceMenu(): {
  openMenu: (request: ChoiceMenuRequest) => void;
  menu: ReactNode;
} {
  const [request, setRequest] = useState<ChoiceMenuRequest | null>(null);
  const openMenu = (asked: ChoiceMenuRequest) => {
    if (Platform.OS !== 'ios') {
      setRequest(asked);
      return;
    }
    const { title, items, onClose } = asked;
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: [...items.map(({ label }) => label), CANCEL],
        cancelButtonIndex: items.length,
        userInterfaceStyle: 'dark',
      },
      (index) => {
        items[index]?.onChoose();
        onClose?.();
      },
    );
  };
  const close = () => {
    setRequest(null);
    request?.onClose?.();
  };
  return {
    openMenu,
    menu: request === null ? null : <ChoiceDialog {...request} onClose={close} />,
  };
}

function ChoiceDialog({ title, items, onClose }: ChoiceMenuRequest & { onClose: () => void }) {
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <SafeAreaProvider>
        {/* Outside the dialog, a touch closes it; the screen readers have the back gesture. */}
        <Pressable
          style={[StyleSheet.absoluteFill, styles.scrim]}
          onPress={onClose}
          accessible={false}
          importantForAccessibility="no"
        />
        <SafeAreaView style={styles.anchor} pointerEvents="box-none">
          <View style={styles.dialog}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <ScrollView style={styles.list}>
              {items.map(({ label, selected, onChoose }) => (
                <Pressable
                  key={label}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  android_ripple={RIPPLE}
                  onPress={() => {
                    onChoose();
                    onClose();
                  }}
                  style={styles.item}
                >
                  <Text style={styles.label}>{label}</Text>
                  {selected ? (
                    <Icon name="check" size={theme.icon.button} color={theme.color.textHigh} />
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const RIPPLE = { color: theme.ripple };

const styles = StyleSheet.create({
  scrim: {
    backgroundColor: theme.color.scrim,
  },
  anchor: {
    flex: 1,
    justifyContent: 'center',
    padding: theme.space[7],
  },
  dialog: {
    flexShrink: 1,
    paddingVertical: theme.space[5],
    borderRadius: theme.radius.xl,
    backgroundColor: theme.color.surface2,
    boxShadow: theme.shadow.popover,
  },
  title: {
    ...nativeTextVariant('title'),
    paddingBottom: theme.space[3],
    paddingHorizontal: theme.space[5],
    color: theme.color.textHigh,
  },
  list: {
    flexGrow: 0,
  },
  item: {
    minHeight: theme.hitTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    paddingVertical: theme.space[2],
    paddingHorizontal: theme.space[5],
  },
  label: {
    ...nativeTextVariant('body'),
    flex: 1,
    color: theme.color.textHigh,
  },
});
