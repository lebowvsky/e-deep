import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useNow } from '@/shared/lib/useNow';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { SyncSnapshot } from '../syncController';
import { syncStatusOf, type SyncStatus } from '../syncStatus';

interface SyncLineProps {
  sync: SyncSnapshot;
  onRetry: () => void;
}

const TONE_COLOR = {
  success: theme.color.success,
  neutral: theme.color.textMed,
  danger: theme.color.danger,
} as const satisfies Record<SyncStatus['tone'], string>;

/** The state of the sync under the title of the log. Its details (screen 61) come with M3. */
export function SyncLine({ sync, onRetry }: SyncLineProps) {
  const now = useNow();
  const status = syncStatusOf(sync, now);
  if (status === null) return null;
  const { tone, icon, label, detail, note, spoken, canRetry } = status;

  return (
    <View>
      <View style={styles.line}>
        <View style={styles.status} accessible accessibilityLabel={spoken}>
          <View style={[styles.badge, styles[tone]]}>
            <Icon name={icon} color={TONE_COLOR[tone]} />
            <Text style={[styles.label, styles[`${tone}Label`]]}>{label}</Text>
          </View>
          {detail !== null ? <Text style={styles.detail}>{detail}</Text> : null}
        </View>
        {canRetry ? (
          <Pressable
            style={styles.retry}
            accessibilityRole="button"
            accessibilityLabel="Réessayer la synchronisation"
            onPress={onRetry}
          >
            <Text style={styles.retryLabel}>Réessayer</Text>
          </Pressable>
        ) : null}
      </View>
      {note !== null ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: theme.space[3],
    minHeight: theme.hitTarget,
  },
  status: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.space[2],
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
    minHeight: theme.size.badge,
    paddingVertical: theme.space[1],
    paddingHorizontal: theme.space[3],
    borderRadius: theme.radius.pill,
  },
  success: { backgroundColor: theme.color.successSoft },
  neutral: { backgroundColor: theme.color.surface2 },
  danger: { backgroundColor: theme.color.dangerSoft },
  label: {
    ...nativeTextVariant('badge'),
    flexShrink: 1,
  },
  successLabel: { color: TONE_COLOR.success },
  neutralLabel: { color: TONE_COLOR.neutral },
  dangerLabel: { color: TONE_COLOR.danger },
  detail: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
    fontVariant: ['tabular-nums'],
  },
  retry: {
    minHeight: theme.hitTarget,
    minWidth: theme.hitTarget,
    justifyContent: 'center',
  },
  retryLabel: {
    ...nativeTextVariant('label'),
    color: theme.color.textHigh,
    textDecorationLine: 'underline',
  },
  note: {
    ...nativeTextVariant('caption'),
    color: theme.color.textMed,
    paddingBottom: theme.space[2],
  },
});
