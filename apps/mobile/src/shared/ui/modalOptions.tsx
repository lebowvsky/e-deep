import { router, type NativeStackNavigationOptions } from 'expo-router';
import { Platform, StyleSheet } from 'react-native';

import { theme } from '@/theme/theme';

import { IconButton } from './IconButton';

const styles = StyleSheet.create({
  bar: { backgroundColor: theme.color.abyss },
  content: { backgroundColor: theme.color.abyss },
});

const CANCEL = 'Annuler';

/** Opened by a link, there is nothing under the modal to go back to. */
function cancel(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/dives');
}

/** « Annuler » as screen options; disabled while the task can no longer be stopped. */
export const cancelButton = (isDisabled = false): NativeStackNavigationOptions =>
  Platform.OS === 'ios'
    ? {
        unstable_headerLeftItems: () => [
          {
            type: 'button',
            label: CANCEL,
            tintColor: theme.color.textHigh,
            disabled: isDisabled,
            onPress: cancel,
          },
        ],
      }
    : {
        headerLeft: () => (
          <IconButton icon="close" label={CANCEL} disabled={isDisabled} onPress={cancel} />
        ),
      };

/** A task over the whole app: its bar drawn by the system, « Annuler » at its start. */
export const modalOptions: NativeStackNavigationOptions = {
  headerShown: true,
  presentation: 'fullScreenModal',
  animation: 'slide_from_bottom',
  title: '',
  headerBackVisible: false,
  headerShadowVisible: false,
  headerStyle: styles.bar,
  headerTintColor: theme.color.textHigh,
  contentStyle: styles.content,
  ...cancelButton(),
};
