import { Platform, StyleSheet } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

const { fontSize, fontWeight } = nativeTextVariant('barTitle');

const styles = StyleSheet.create({
  bar: { backgroundColor: theme.color.abyss },
  title: { fontSize, fontWeight, color: theme.color.textHigh },
  largeTitle: { color: theme.color.textHigh },
  content: { backgroundColor: theme.color.abyss },
});

/**
 * The header of a tab, drawn by the system: a large title that folds on scroll on iOS, the top app
 * bar on Android. On iOS its screen must scroll, with `contentInsetAdjustmentBehavior="automatic"`.
 */
export const tabStackOptions = {
  headerLargeTitleEnabled: true,
  headerLargeTitleShadowVisible: false,
  headerShadowVisible: false,
  // None on iOS: since iOS 26 the header is transparent, and a background hides the large title.
  headerStyle: Platform.OS === 'android' ? styles.bar : undefined,
  headerTitleStyle: styles.title,
  headerLargeTitleStyle: styles.largeTitle,
  headerTintColor: theme.color.textHigh,
  contentStyle: styles.content,
} as const;
