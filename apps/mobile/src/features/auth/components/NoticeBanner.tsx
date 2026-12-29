import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { announce } from '@/shared/lib/announce';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

interface NoticeBannerProps {
  tone: 'info' | 'success';
  title: string;
  message: string;
}

/** What has happened to the session, above the sign-in (screens 52 and 73); announced. */
export function NoticeBanner({ tone, title, message }: NoticeBannerProps) {
  useEffect(() => {
    announce(`${title}. ${message}`);
  }, [title, message]);

  const isDone = tone === 'success';
  return (
    <View
      accessible
      accessibilityLiveRegion="polite"
      style={[styles.banner, isDone && styles.done]}
    >
      <Icon
        name={isDone ? 'done' : 'info'}
        size={theme.iconSize.xl}
        color={isDone ? theme.color.success : theme.color.textMed}
      />
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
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
  done: {
    backgroundColor: theme.color.successSoft,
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
