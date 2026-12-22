import { StyleSheet, Text } from 'react-native';

import { textVariant, theme } from '@/theme/theme';

/** An error said once by the screen readers (alert role, polite live region on Android). */
export function AlertBanner({ message }: { message: string }) {
  return (
    <Text style={styles.banner} accessibilityRole="alert" accessibilityLiveRegion="polite">
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  banner: {
    ...textVariant('body'),
    color: theme.color.danger,
    padding: theme.space[3],
    borderRadius: theme.radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.dangerLine,
    backgroundColor: theme.color.dangerSoft,
  },
});
