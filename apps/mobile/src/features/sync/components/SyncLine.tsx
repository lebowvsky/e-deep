import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { LocalChanges } from '@/shared/lib/localStore/logbook';
import { useNow } from '@/shared/lib/useNow';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { SyncSnapshot } from '../syncController';
import { syncStatusOf, type SyncStatus } from '../syncStatus';

interface SyncLineProps {
  sync: SyncSnapshot;
  /** Not known before the first read. */
  changes: LocalChanges | undefined;
  onRetry: () => void;
  /** Opens the details (screen 61). */
  onOpen: () => void;
}

const TONE_COLOR = {
  success: theme.color.success,
  neutral: theme.color.textMed,
  warning: theme.color.warning,
  danger: theme.color.danger,
} as const satisfies Record<SyncStatus['tone'], string>;

/** The state of the sync under the title of the log (screen 60). */
export function SyncLine({ sync, changes, onRetry, onOpen }: SyncLineProps) {
  const now = useNow();
  const status = syncStatusOf(sync, now, changes);
  if (status === null) return null;
  const { tone, icon, label, blockedLabel, detail, note, spoken, canRetry } = status;

  return (
    <View>
      <View style={styles.line}>
        <Pressable
          style={styles.status}
          accessibilityRole="button"
          accessibilityLabel={spoken}
          onPress={onOpen}
        >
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
          {detail !== null ? <Text style={styles.detail}>{detail}</Text> : null}
          <Icon name="open" />
        </Pressable>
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
    minHeight: theme.hitTarget,
  },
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
