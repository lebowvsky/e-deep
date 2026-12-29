import type { NativeStackNavigationOptions } from 'expo-router';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { nativeTextVariant, theme } from '@/theme/theme';

import { Icon, iosSymbolOf, type IconName } from './Icon';

export interface MenuAction {
  label: string;
  icon: IconName;
  destructive?: boolean;
  onPress: () => void;
}

const LABEL = 'Plus d’actions';

/**
 * The overflow menu at the end of a header, as screen options. iOS draws its own; React Native has no
 * such menu on Android (Expo Router's needs `@expo/ui`), where the app draws it as Material does.
 */
export function headerMenu(actions: readonly MenuAction[]): NativeStackNavigationOptions {
  if (Platform.OS !== 'ios') return { headerRight: () => <OverflowMenu actions={actions} /> };
  return {
    unstable_headerRightItems: () => [
      {
        type: 'menu',
        label: LABEL,
        accessibilityLabel: LABEL,
        icon: { type: 'sfSymbol', name: iosSymbolOf('menu') },
        menu: {
          items: actions.map(({ label, icon, destructive = false, onPress }) => ({
            type: 'action',
            label,
            icon: { type: 'sfSymbol', name: iosSymbolOf(icon) },
            destructive,
            onPress,
          })),
        },
      },
    ],
  };
}

function OverflowMenu({ actions }: { actions: readonly MenuAction[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={LABEL}
        accessibilityState={{ expanded: isOpen }}
        android_ripple={BUTTON_RIPPLE}
        onPress={() => setIsOpen(true)}
        style={styles.button}
      >
        <Icon name="menu" size={theme.icon.button} />
      </Pressable>
      <Modal
        visible={isOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}
      >
        <SafeAreaProvider>
          {/* Outside the menu, a touch closes it; the screen readers have the back gesture. */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={close}
            accessible={false}
            importantForAccessibility="no"
            testID="menu-backdrop"
          />
          <SafeAreaView edges={TOP} style={styles.anchor} pointerEvents="box-none">
            <View accessibilityRole="menu" style={styles.menu}>
              {actions.map(({ label, icon, destructive = false, onPress }) => (
                <Pressable
                  key={label}
                  accessibilityRole="menuitem"
                  android_ripple={ITEM_RIPPLE}
                  onPress={() => {
                    close();
                    onPress();
                  }}
                  style={styles.item}
                >
                  <Icon
                    name={icon}
                    size={theme.icon.button}
                    color={destructive ? theme.color.danger : theme.color.textHigh}
                  />
                  <Text style={[styles.label, destructive && styles.destructive]}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </>
  );
}

const TOP = ['top'] as const;
const BUTTON_RIPPLE = { color: theme.ripple, borderless: true };
const ITEM_RIPPLE = { color: theme.ripple };

const styles = StyleSheet.create({
  button: {
    minWidth: theme.size.iconButton,
    minHeight: theme.size.iconButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Under the button: below the content of the bar. */
  anchor: {
    paddingTop: theme.size.iconButton,
    paddingHorizontal: theme.space[2],
    alignItems: 'flex-end',
  },
  menu: {
    minWidth: '50%',
    paddingVertical: theme.space[2],
    borderRadius: theme.radius.sm,
    backgroundColor: theme.color.surface2,
    boxShadow: theme.shadow.popover,
  },
  item: {
    minHeight: theme.hitTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    padding: theme.space[3],
  },
  label: {
    ...nativeTextVariant('body'),
    flexShrink: 1,
    color: theme.color.textHigh,
  },
  destructive: {
    color: theme.color.danger,
  },
});
