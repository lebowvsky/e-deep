import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { SyncStatus } from '../syncStatus';

const TONE_COLOR = {
  success: theme.color.success,
  neutral: theme.color.textMed,
  warning: theme.color.warning,
  danger: theme.color.danger,
} as const satisfies Record<SyncStatus['tone'], string>;

/** The state of the sync in a few words; what it is in says it to the screen readers. */
export function SyncBadge({ status }: { status: SyncStatus }) {
  const { tone, icon, label, blockedLabel } = status;
  return (
    <View style={[styles.badge, styles[tone]]}>
      <Icon name={icon} color={TONE_COLOR[tone]} />
      <Text style={[styles.label, styles[`${tone}Label`]]}>{label}</Text>
      {blockedLabel !== undefined ? (
        <>
          <Text style={[styles.label, styles.neutralLabel]}>·</Text>
          <Icon name="warning" color={TONE_COLOR.warning} />
          <Text style={[styles.label, styles.warningLabel]}>{blockedLabel}</Text>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.space[2],
    minHeight: theme.size.badge,
    paddingVertical: theme.space[1],
    paddingHorizontal: theme.space[3],
    borderRadius: theme.radius.pill,
  },
  success: { backgroundColor: theme.color.successSoft },
  neutral: { backgroundColor: theme.color.surface2 },
  warning: { backgroundColor: theme.color.warningSoft },
  danger: { backgroundColor: theme.color.dangerSoft },
  label: {
    ...nativeTextVariant('badge'),
    flexShrink: 1,
  },
  successLabel: { color: TONE_COLOR.success },
  neutralLabel: { color: TONE_COLOR.neutral },
  warningLabel: { color: TONE_COLOR.warning },
  dangerLabel: { color: TONE_COLOR.danger },
});
