import { summarize, type DivesSummary } from '@e-deep/client/dives';
import { formatDiveCount, formatHoursMinutes } from '@e-deep/client/format';
import { useEffect, useMemo, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
} from 'react-native';

import { useSession, type SignedInSession } from '@/features/auth/session/SessionProvider';
import { SyncLine } from '@/features/sync/components/SyncLine';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import { noteOf } from '@/features/sync/syncStatus';
import { useRequestedSync } from '@/features/sync/useRequestedSync';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { nativeTextVariant, theme } from '@/theme/theme';

import { spokenTotal } from '../diveText';
import { useLogbook } from '../hooks/useLogbook';
import { toLogbookRows, type LogbookRow } from '../logbookRows';
import { DiveCard } from './DiveCard';
import { FirstDownload } from './FirstDownload';
import { MonthHeader } from './MonthHeader';

const DOWNLOAD_FAILED = 'Le téléchargement n’a pas abouti';

/**
 * The « Carnet » tab (screens 10, 14 and 15), read from the local base. Its title is the native
 * header's. A log never downloaded whole is not shown: the diver would miss dives without knowing.
 */
export function LogbookScreen() {
  const session = useSession();
  const sync = useSync();
  // Only rendered under `SignedInGate`; the narrowing is for the types.
  if (session.status !== 'signed-in') return null;
  if (sync.hasLog === true) return <Logbook session={session} sync={sync} />;
  if (!sync.isRunning && sync.issue !== null) return <DownloadFailed sync={sync} />;
  return (
    <Page>
      {sync.hasLog === false ? <FirstDownload receivedDives={sync.receivedDives} /> : null}
    </Page>
  );
}

/** A state without a list, scrolling like it: the native title needs it, and enlarged text too. */
function Page({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      {children}
    </ScrollView>
  );
}

function DownloadFailed({ sync: { issue, refresh } }: { sync: Sync }) {
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(DOWNLOAD_FAILED);
  }, []);
  return (
    <Page>
      <EmptyState
        icon="syncFailed"
        title={DOWNLOAD_FAILED}
        message={
          (issue === null ? null : noteOf(issue)) ??
          'Il faut du réseau pour ce premier chargement. Rien n’est perdu : ton carnet est toujours sur ton compte.'
        }
      >
        <Button label="Réessayer" onPress={() => void refresh()} />
      </EmptyState>
    </Page>
  );
}

function renderRow({ item }: { item: LogbookRow }) {
  return item.kind === 'month' ? (
    <MonthHeader month={item.month} total={item.total} />
  ) : (
    <DiveCard dive={item.dive} isDeepest={item.isDeepest} />
  );
}

const keyOf = (row: LogbookRow) => row.key;

function Logbook({ session, sync }: { session: SignedInSession; sync: Sync }) {
  const { data: dives, isError, refetch } = useLogbook(session);
  const { isRequested, requestSync } = useRequestedSync(sync);
  const summary = useMemo(() => summarize(dives ?? []), [dives]);
  const rows = useMemo(() => toLogbookRows(dives ?? [], summary), [dives, summary]);

  if (isError) {
    return (
      <Page>
        <EmptyState
          icon="warning"
          title="Données illisibles"
          message="Les données de l’app sur cet appareil n’ont pas pu être lues. Réessaie, ou déconnecte-toi pour repartir de zéro."
        >
          <Button label="Réessayer" onPress={() => void refetch()} />
        </EmptyState>
      </Page>
    );
  }
  return (
    <FlatList
      testID="logbook"
      style={styles.screen}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      data={rows}
      keyExtractor={keyOf}
      renderItem={renderRow}
      ListHeaderComponent={
        <>
          <SyncLine sync={sync} onRetry={requestSync} />
          {summary.count > 0 ? <Totals summary={summary} /> : null}
        </>
      }
      // Nothing is said to be empty before the first read.
      ListEmptyComponent={dives === undefined ? undefined : <EmptyLog />}
      refreshControl={
        <RefreshControl
          refreshing={isRequested}
          onRefresh={requestSync}
          tintColor={theme.color.textMed}
          colors={[theme.color.accent]}
          progressBackgroundColor={theme.color.surface2}
        />
      }
    />
  );
}

function Totals({ summary: { count, totalMinutes } }: { summary: DivesSummary }) {
  return (
    <Text style={styles.totals} accessibilityLabel={spokenTotal({ count, minutes: totalMinutes })}>
      {`${formatDiveCount(count)} · ${formatHoursMinutes(totalMinutes)}`}
    </Text>
  );
}

/** Screen 14, without its button until a dive can be entered in the app (M2). */
function EmptyLog() {
  return (
    <EmptyState
      icon="logbook"
      title="Ton carnet est vide"
      message="Ajoute ta première plongée sur edeep-diving.com : elle s’affichera ici."
    />
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.color.abyss,
  },
  content: {
    gap: theme.space[3],
    paddingHorizontal: theme.space[4],
    paddingBottom: theme.space[5],
  },
  totals: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
    paddingVertical: theme.space[2],
  },
});
