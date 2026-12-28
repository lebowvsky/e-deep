import { StyleSheet, Text, View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

import { Icon } from './Icon';

interface TagProps {
  label: string;
  /** What the screen readers say instead of the label. */
  spoken?: string;
  /** With its icon: the colour never says it alone. */
  tone?: 'neutral' | 'success' | 'warning';
  /** On a card (`surface1`), a tag is one step lighter. */
  onCard?: boolean;
}

/** A word about something, which opens nothing: « Palier OK », « Nitrox 32 », a species. */
export function Tag({ label, spoken = label, tone = 'neutral', onCard = false }: TagProps) {
  return (
    <View
      accessible
      accessibilityLabel={spoken}
      style={[styles.tag, onCard && styles.onCard, styles[tone]]}
    >
      {tone === 'neutral' ? null : (
        <Icon name={tone === 'success' ? 'check' : 'warning'} color={theme.color[tone]} />
      )}
      <Text style={[styles.label, styles[`${tone}Label`]]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
    minHeight: theme.size.badge,
    maxWidth: '100%',
    paddingVertical: theme.space[1],
    paddingHorizontal: theme.space[3],
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface1,
  },
  onCard: {
    backgroundColor: theme.color.surface2,
  },
  neutral: {},
  success: {
    backgroundColor: theme.color.successSoft,
  },
  warning: {
    backgroundColor: theme.color.warningSoft,
  },
  label: {
    ...nativeTextVariant('badge'),
    flexShrink: 1,
  },
  neutralLabel: {
    color: theme.color.textMed,
  },
  successLabel: {
    color: theme.color.success,
  },
  warningLabel: {
    color: theme.color.warning,
  },
});
