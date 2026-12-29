import { StyleSheet, Text, View } from 'react-native';

import type { UnsentState } from '@/shared/lib/localStore/logbook';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import { UNSENT_TEXT } from '../../unsentText';

/** Between the tags and the measures of a dive the server does not have as it is (screen 23). */
export function UnsentBanner({ state }: { state: UnsentState }) {
  const { tone, icon, title, message } = UNSENT_TEXT[state];
  return (
    <View accessible style={[styles.banner, tone === 'warning' && styles.warning]}>
      <Icon
        name={icon}
        size={theme.iconSize.xl}
        color={tone === 'warning' ? theme.color.warning : theme.color.textMed}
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
    padding: theme.space[4],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface1,
  },
  warning: {
    backgroundColor: theme.color.warningSoft,
  },
  texts: {
    flex: 1,
    gap: theme.space[1],
  },
  title: {
    ...nativeTextVariant('label'),
    color: theme.color.textHigh,
  },
  message: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
  },
});
