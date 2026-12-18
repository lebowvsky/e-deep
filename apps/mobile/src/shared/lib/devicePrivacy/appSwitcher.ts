import { enableAppSwitcherProtectionAsync } from 'expo-screen-capture';
import { Platform } from 'react-native';

import { hideRecentsPreview } from '../../../../modules/device-privacy';

// The maximum of expo-screen-capture (0 to 1): nothing of the screen stays readable.
const FULL_BLUR = 1;

/**
 * D57: the app switcher shows no content, screenshots stay allowed. iOS blurs the snapshot
 * (expo-screen-capture); Android 13+ blanks the recents preview (local module), not FLAG_SECURE,
 * which would block screenshots.
 */
export async function protectAppSwitcher(): Promise<void> {
  if (Platform.OS === 'ios') {
    await enableAppSwitcherProtectionAsync(FULL_BLUR);
    return;
  }
  hideRecentsPreview();
}
