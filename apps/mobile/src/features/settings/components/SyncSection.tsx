import { formatTimeAgo } from '@e-deep/client/format';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { SyncDetailsSheet } from '@/features/dives/components/SyncDetailsSheet';
import { useLocalChanges, useLogbook } from '@/features/dives/hooks/useLogbook';
import type { LogbookDive } from '@/features/dives/toLoggedDive';
import { SyncBadge } from '@/features/sync/components/SyncBadge';
import { useSync } from '@/features/sync/SyncProvider';
import { APP_OUTDATED, spokenTimeAgo, syncStatusOf } from '@/features/sync/syncStatus';
import { useRequestedSync } from '@/features/sync/useRequestedSync';
import { useNow } from '@/shared/lib/useNow';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import { ActionCell, cellStyles, RIPPLE, Section } from './SettingsCells';

const NO_DIVES: LogbookDive[] = [];

/** « Synchronisation »: its state, which opens its details (screen 61), and « Synchroniser maintenant ». */
export function SyncSection({ session }: { session: SignedInSession }) {
  const sync = useSync();
  const now = useNow();
  const { data: changes } = useLocalChanges(session);
  const { data: dives } = useLogbook(session);
  // The log, mounted under its own tab, says every failure; but not, before the first download, that
  // the app is too old.
  const isSaidByLog = sync.issue !== 'client-outdated' || sync.hasLog === true;
  const { requestSync } = useRequestedSync(sync, session.logbook.countChanges, isSaidByLog);
  const [isOpen, setIsOpen] = useState(false);

  // Before the first download there is no state to detail: the log says where it is.
  const status = sync.hasLog === true ? syncStatusOf(sync, now, changes) : null;
  const timeAgo = sync.lastPulledAt === null ? null : formatTimeAgo(sync.lastPulledAt, now);
  // An outdated app cannot sync, however often it is asked to.
  const canSync = sync.issue !== 'client-outdated';
  if (status === null && !canSync) {
    return (
      <Section title="Synchronisation">
        <View style={cellStyles.cell}>
          <Text style={cellStyles.label}>{APP_OUTDATED}</Text>
        </View>
      </Section>
    );
  }

  return (
    <Section title="Synchronisation">
      {status === null ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[
            status.stateSpoken,
            timeAgo === null ? null : `dernière synchronisation ${spokenTimeAgo(timeAgo)}`,
            'voir le détail',
          ]
            .filter((part) => part !== null)
            .join(', ')}
          android_ripple={RIPPLE}
          onPress={() => setIsOpen(true)}
          style={({ pressed }) => [
            cellStyles.cell,
            cellStyles.twoLines,
            canSync && cellStyles.separated,
            pressed && cellStyles.pressed,
          ]}
        >
          <View style={styles.state}>
            <View style={styles.texts}>
              <Text style={cellStyles.label}>État</Text>
              {timeAgo === null ? null : <Text style={styles.last}>Dernière : {timeAgo}</Text>}
            </View>
            <SyncBadge status={status} />
          </View>
          <Icon name="open" />
        </Pressable>
      )}
      {canSync ? (
        <ActionCell
          icon="sync"
          label="Synchroniser maintenant"
          isBusy={sync.isRunning}
          onPress={requestSync}
        />
      ) : null}
      {isOpen ? (
        <SyncDetailsSheet
          session={session}
          sync={sync}
          dives={dives ?? NO_DIVES}
          onSync={requestSync}
          onClose={() => setIsOpen(false)}
        />
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  /** The badge goes under the text when they do not fit side by side. */
  state: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space[2],
  },
  texts: { flexShrink: 1 },
  last: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
    fontVariant: ['tabular-nums'],
  },
});
