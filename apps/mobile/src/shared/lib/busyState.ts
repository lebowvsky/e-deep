import { Platform, type AccessibilityProps } from 'react-native';

/**
 * What a control in progress says of itself. React Native says « busy » on iOS, in English whatever the
 * language: there, it is said as a value.
 */
export function busyState(
  isBusy: boolean,
  isDisabled: boolean,
): Pick<AccessibilityProps, 'accessibilityState' | 'accessibilityValue'> {
  if (Platform.OS !== 'ios') return { accessibilityState: { disabled: isDisabled, busy: isBusy } };
  return {
    accessibilityState: { disabled: isDisabled },
    ...(isBusy && { accessibilityValue: { text: 'en cours' } }),
  };
}
