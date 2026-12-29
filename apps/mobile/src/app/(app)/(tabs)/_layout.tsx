import { NativeTabs } from 'expo-router/native-tabs';
import { Platform, StyleSheet } from 'react-native';

import { accountStepOf } from '@/features/auth/api/sessionMe';
import { useSession } from '@/features/auth/session/SessionProvider';
import { AccountStepScreen } from '@/features/consent/components/AccountStepScreen';
import { theme } from '@/theme/theme';

const styles = StyleSheet.create({
  label: { color: theme.color.textMed },
  selectedLabel: { color: theme.color.textHigh },
});

// iOS draws its bar from the dark style alone; Material would take the colours of the device.
const androidColors = {
  backgroundColor: theme.color.surface0,
  indicatorColor: theme.color.accentSoft,
  rippleColor: theme.ripple,
  iconColor: { default: theme.color.textMed, selected: theme.color.accent },
  labelStyle: { default: styles.label, selected: styles.selectedLabel },
};

/**
 * Native tabs (D91): the system draws the bar, only the labels, the order, the icons and the tint are
 * ours.
 *
 * What the API asks for first takes their place, a link to any of their screens included.
 */
export default function TabsLayout() {
  const session = useSession();
  if (session.status === 'signed-in' && accountStepOf(session.me) !== null) {
    return <AccountStepScreen />;
  }
  return (
    <NativeTabs
      tintColor={theme.color.accent}
      {...(Platform.OS === 'android' ? androidColors : undefined)}
    >
      <NativeTabs.Trigger name="dives">
        <NativeTabs.Trigger.Label>Carnet</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="book.closed" md="menu_book" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="sites">
        <NativeTabs.Trigger.Label>Sites</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="map" md="map" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Réglages</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
