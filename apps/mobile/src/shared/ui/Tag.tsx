import { StyleSheet, Text, View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

import { Icon, type IconName } from './Icon';

interface TagProps {
  label: string;
  /** What the screen readers say instead of the label. */
  spoken?: string;
  /** With its icon: the colour never says it alone. */
  tone?: 'neutral' | 'success' | 'warning';
  /** The tone's by default: none for `neutral`. */
  icon?: IconName;
  /** On a card (`surface1`), a tag is one step lighter. */
  onCard?: boolean;
}

const TONE_ICON = { neutral: null, success: 'check', warning: 'warning' } as const;
const TONE_COLOR = {
  neutral: theme.color.textMed,
  success: theme.color.success,
  warning: theme.color.warning,
} as const;

/** A word about something, which opens nothing: « Palier OK », « Nitrox 32 », a species. */
export function Tag({ label, spoken = label, tone = 'neutral', icon, onCard = false }: TagProps) {
  const iconName = icon ?? TONE_ICON[tone];
  return (
    <View
      accessible
      accessibilityLabel={spoken}
      style={[styles.tag, onCard && styles.onCard, styles[tone]]}
    >
      {iconName === null ? null : <Icon name={iconName} color={TONE_COLOR[tone]} />}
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
    color: TONE_COLOR.neutral,
  },
  successLabel: {
    color: TONE_COLOR.success,
  },
  warningLabel: {
    color: TONE_COLOR.warning,
  },
});
