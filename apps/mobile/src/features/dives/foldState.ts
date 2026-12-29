import { Platform, type AccessibilityProps } from 'react-native';

/**
 * What a button that folds says of itself. React Native never says « collapsed » on iOS, and says « expanded »
 * in English: there, `said` gives the state as a value.
 */
export function foldState(
  isOpen: boolean,
  said: string,
): Pick<AccessibilityProps, 'accessibilityState' | 'accessibilityValue'> {
  return Platform.OS === 'ios'
    ? { accessibilityValue: { text: said } }
    : { accessibilityState: { expanded: isOpen } };
}
