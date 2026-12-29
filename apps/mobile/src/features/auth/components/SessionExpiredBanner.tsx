import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { announce } from '@/shared/lib/announce';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

const TITLE = 'Ta session a expiré';

function messageOf(unsyncedCount: number | null): string {
  if (unsyncedCount === null || unsyncedCount === 0) {
    return 'Reconnecte-toi : tes données sont gardées sur l’appareil.';
  }
  return unsyncedCount === 1
    ? 'Reconnecte-toi : ta modification est gardée sur l’appareil.'
    : `Reconnecte-toi : tes ${unsyncedCount} modifications sont gardées sur l’appareil.`;
}

/** Above the sign-in once a session has expired (screen 52): the data is hidden, not lost. */
export function SessionExpiredBanner({ unsyncedCount }: { unsyncedCount: number | null }) {
  const message = messageOf(unsyncedCount);

  useEffect(() => {
    announce(`${TITLE}. ${message}`);
  }, [message]);

  return (
    <View accessible accessibilityLiveRegion="polite" style={styles.banner}>
      <Icon name="info" size={theme.iconSize.xl} />
      <View style={styles.texts}>
        <Text style={styles.title}>{TITLE}</Text>
        <Text style={styles.message}>{message}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    gap: theme.space[3],
    paddingVertical: theme.space[3],
    paddingHorizontal: theme.space[4],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface1,
  },
  texts: {
    flex: 1,
    gap: theme.space[1],
  },
  title: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  message: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
  },
});
