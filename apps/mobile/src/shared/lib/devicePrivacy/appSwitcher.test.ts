import { enableAppSwitcherProtectionAsync, preventScreenCaptureAsync } from 'expo-screen-capture';
import { Platform } from 'react-native';

import { hideRecentsPreview } from '../../../../modules/device-privacy';
import { protectAppSwitcher } from './appSwitcher';

jest.mock('../../../../modules/device-privacy');
jest.mock('expo-screen-capture', () => ({
  enableAppSwitcherProtectionAsync: jest.fn(() => Promise.resolve()),
  preventScreenCaptureAsync: jest.fn(() => Promise.resolve()),
}));

const initialOS = Platform.OS;

afterEach(() => {
  Platform.OS = initialOS;
  jest.clearAllMocks();
});

describe('protectAppSwitcher', () => {
  it('iOS: blurs the app switcher at full intensity', async () => {
    Platform.OS = 'ios';

    await protectAppSwitcher();

    expect(enableAppSwitcherProtectionAsync).toHaveBeenCalledWith(1);
    expect(hideRecentsPreview).not.toHaveBeenCalled();
  });

  it('Android: hides the recents preview, without FLAG_SECURE so screenshots stay allowed', async () => {
    Platform.OS = 'android';

    await protectAppSwitcher();

    expect(hideRecentsPreview).toHaveBeenCalled();
    expect(enableAppSwitcherProtectionAsync).not.toHaveBeenCalled();
    expect(preventScreenCaptureAsync).not.toHaveBeenCalled();
  });
});
