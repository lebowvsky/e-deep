import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Says a message shown in an alert area: Android reads that area through its live region; iOS has
 * none, the message is announced.
 */
export function announce(message: string): void {
  if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
}
