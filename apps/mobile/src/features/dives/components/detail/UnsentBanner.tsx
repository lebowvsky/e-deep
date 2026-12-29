import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/shared/ui/Icon';
import { InlineLink } from '@/shared/ui/InlineLink';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { LogbookDive } from '../../toLoggedDive';
import { isAbandonable, UNSENT_TEXT, unsentMessage } from '../../unsentText';

interface UnsentBannerProps {
  dive: LogbookDive;
  onFix: () => void;
  onAbandon: () => void;
  onChoose: () => void;
}

/** Between the tags and the measures of a dive the server does not have as it is (screen 23). */
export function UnsentBanner({ dive, onFix, onAbandon, onChoose }: UnsentBannerProps) {
  const { unsent } = dive;
  if (unsent === null) return null;
  const { tone, icon, title } = UNSENT_TEXT[unsent];
  return (
    <View style={[styles.banner, tone === 'warning' && styles.warning]}>
      <Icon
        name={icon}
        size={theme.iconSize.xl}
        color={tone === 'warning' ? theme.color.warning : theme.color.textMed}
      />
      <View style={styles.content}>
        <View accessible style={styles.texts}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{unsentMessage(unsent, dive)}</Text>
        </View>
        {unsent === 'to-fix' ? <InlineLink label="Corriger" onPress={onFix} /> : null}
        {unsent === 'changed-elsewhere' ? (
          <InlineLink label="Choisir une version" onPress={onChoose} />
        ) : null}
        {isAbandonable(dive) ? (
          <InlineLink label="Abandonner cette modification" onPress={onAbandon} />
        ) : null}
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
  content: {
    flex: 1,
  },
  texts: {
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
