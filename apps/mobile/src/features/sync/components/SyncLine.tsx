import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { LocalChanges } from '@/shared/lib/localStore/logbook';
import { useNow } from '@/shared/lib/useNow';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { SyncSnapshot } from '../syncController';
import { syncStatusOf } from '../syncStatus';
import { SyncBadge } from './SyncBadge';

interface SyncLineProps {
  sync: SyncSnapshot;
  /** Not known before the first read. */
  changes: LocalChanges | undefined;
  onRetry: () => void;
  /** Opens the details (screen 61). */
  onOpen: () => void;
}

/** The state of the sync under the title of the log (screen 60). */
export function SyncLine({ sync, changes, onRetry, onOpen }: SyncLineProps) {
  const now = useNow();
  const status = syncStatusOf(sync, now, changes);
  // Its button stays while it runs: the focus of the screen readers is on it.
  const [isRetrying, setIsRetrying] = useState(false);
  if (isRetrying && !sync.isRunning && status?.canRetry !== true) setIsRetrying(false);
  if (status === null) return null;
  const { detail, note, spoken, canRetry } = status;

  return (
    <View>
      <View style={styles.line}>
        <Pressable
          style={styles.status}
          accessibilityRole="button"
          accessibilityLabel={spoken}
          onPress={onOpen}
        >
          <SyncBadge status={status} />
          {detail !== null ? <Text style={styles.detail}>{detail}</Text> : null}
          <Icon name="open" />
        </Pressable>
        {canRetry || isRetrying ? (
          <Pressable
            style={[styles.retry, !canRetry && styles.disabled]}
            disabled={!canRetry}
            accessibilityState={{ disabled: !canRetry }}
            accessibilityRole="button"
            accessibilityLabel="Réessayer la synchronisation"
            onPress={() => {
              setIsRetrying(true);
              onRetry();
            }}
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
  disabled: {
    opacity: theme.opacity.disabled,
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
