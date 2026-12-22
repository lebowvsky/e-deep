// Typed wrapper of the local native module DevicePrivacy (D57). Tests never load the native code:
// they call `jest.mock` on this file, which picks `__mocks__/index.ts`.
import { requireNativeModule } from 'expo';
import { Platform } from 'react-native';

interface DevicePrivacyNativeModule {
  excludeFromBackup(path: string): void;
  isExcludedFromBackup(path: string): boolean;
  hideRecentsPreview(): void;
}

const native = requireNativeModule<DevicePrivacyNativeModule>('DevicePrivacy');

/**
 * iOS: excludes a directory (created when absent) or a file from the iCloud backup; a plain path or
 * a `file://` URI. Android: no-op, the app has `allowBackup: false`.
 * @throws when iOS refuses the flag.
 */
export function excludeFromBackup(path: string): void {
  native.excludeFromBackup(path);
}

/** iOS: whether the path is excluded from the iCloud backup. Android: `null`, no per-path flag. */
export function isExcludedFromBackup(path: string): boolean | null {
  return Platform.OS === 'ios' ? native.isExcludedFromBackup(path) : null;
}

/**
 * Android 13+: blanks the app's preview in the recents screen, screenshots still allowed. No-op
 * below Android 13 and on iOS (expo-screen-capture blurs the switcher there).
 */
export function hideRecentsPreview(): void {
  native.hideRecentsPreview();
}
