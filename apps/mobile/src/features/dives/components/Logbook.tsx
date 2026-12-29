import {
  filterDives,
  isGroupedByMonth,
  withoutFilter,
  withoutFilters,
  type DivesFilterKey,
  type DivesQuery,
  type LoggedDive,
} from '@e-deep/client/dives';
import { Stack, useIsFocused, useRouter, type NativeStackNavigationOptions } from 'expo-router';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type Ref,
} from 'react';
import { FlatList, Platform, RefreshControl, StyleSheet, type Text } from 'react-native';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { SyncLine } from '@/features/sync/components/SyncLine';
import { UpdateRequired } from '@/features/sync/components/UpdateRequired';
import type { Sync } from '@/features/sync/SyncProvider';
import { useRequestedSync } from '@/features/sync/useRequestedSync';
import { useUpdateNotice } from '@/features/sync/useUpdateNotice';
import type { LostChange, MergedSite } from '@/shared/lib/localStore/logbook';
import { speakFrom } from '@/shared/lib/speakFrom';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { iosSymbolOf } from '@/shared/ui/Icon';
import { SearchBar, SearchField } from '@/shared/ui/SearchBar';
import { theme } from '@/theme/theme';

import { foundDives } from '../diveText';
import { DiveNoticeToast } from '../DiveNotice';
import { useCountAnnouncement } from '../hooks/useCountAnnouncement';
import { useLocalChanges, useLogbook, useLostChanges, useMergedSites } from '../hooks/useLogbook';
import { useLogbookSelection } from '../hooks/useLogbookSelection';
import { useNoticeAnnouncement } from '../hooks/useNoticeAnnouncement';
import type { LogbookRow } from '../logbookRows';
import type { LogbookDive } from '../toLoggedDive';
import { DiveCard } from './DiveCard';
import { FilterBar } from './FilterBar';
import { FiltersSheet, type SheetSection } from './FiltersSheet';
import { LogNotices } from './LogNotices';
import { MonthHeader } from './MonthHeader';
import { NewDiveFab } from './NewDiveFab';
import { NoResults } from './NoResults';
import { Page, pageStyles } from './Page';
import { ResultsLine } from './ResultsLine';
import { SyncDetailsSheet } from './SyncDetailsSheet';
import { UnreadableLog } from './UnreadableLog';

const NO_DIVES: LoggedDive[] = [];
const NO_LOG: LogbookDive[] = [];
const NO_LOST_CHANGES: LostChange[] = [];
const NO_MERGED_SITES: MergedSite[] = [];
const NEW_DIVE = '/dives/new';
const SEARCHED = 'Site, plongeur, note…';
const keyOf = (row: LogbookRow) => row.key;

/** The downloaded log: its search, its filters, its dives. */
export function Logbook({ session, sync }: { session: SignedInSession; sync: Sync }) {
  const { data, isError, refetch } = useLogbook(session);
  const dives = data ?? NO_DIVES;
  const { data: changes } = useLocalChanges(session);
  /** By id: the selection only carries what the web's rules know of a dive. */
  const unsentStates = useMemo(() => new Map(data?.map(({ id, unsent }) => [id, unsent])), [data]);
  const { query, setQuery, updateQuery, facets, selection } = useLogbookSelection(dives);
  const onSearch = useCallback(
    (q: string) => setQuery((current) => ({ ...current, q })),
    [setQuery],
  );
  const [isSearching, setIsSearching] = useState(false);
  const closeSearch = useCallback(() => {
    setIsSearching(false);
    onSearch('');
  }, [onSearch]);
  /** The open sheet, and the section it opens on. */
  const [sheet, setSheet] = useState<{ section?: SheetSection | undefined } | null>(null);
  const [isSyncOpen, setIsSyncOpen] = useState(false);
  const isFocused = useIsFocused();
  const updateNotice = useUpdateNotice(sync.issue);
  // Not under an open sheet: it would leave with the log.
  const isUpdateRequired = updateNotice.isShown && !isSyncOpen && sheet === null;
  const { isRequested, requestSync } = useRequestedSync(
    sync,
    session.logbook.countChanges,
    // From another tab, the failure is still said here: the settings leave it to the log.
    isUpdateRequired && isFocused,
  );
  const { data: lostChanges = NO_LOST_CHANGES } = useLostChanges(session);
  const { data: mergedSites = NO_MERGED_SITES } = useMergedSites(session);
  useNoticeAnnouncement(
    lostChanges,
    mergedSites,
    isFocused && !isSearching && !isUpdateRequired && !isSyncOpen && sheet === null,
  );
  const skipCount = useCountAnnouncement(selection.query, foundDives(selection.summary.count));

  /** What stays when a filter or a notice goes: the count, or the title of the empty log. */
  const landing = useRef<ComponentRef<typeof Text>>(null);
  const isFilterGone = useRef(false);
  useEffect(() => {
    // Once the count is the new one: it follows the query a little later.
    if (!isFilterGone.current) return;
    isFilterGone.current = false;
    // It says the count.
    skipCount();
    speakFrom(landing.current);
  }, [selection.query, skipCount]);

  const router = useRouter();
  // `navigate`, not `push`: two quick taps open the dive once.
  const open = useCallback(
    (id: string) => router.navigate({ pathname: '/dives/[id]', params: { id } }),
    [router],
  );
  const addDive = useCallback(() => router.navigate(NEW_DIVE), [router]);
  const { q, sort } = selection.query;
  const withYear = !isGroupedByMonth(sort);
  const renderRow = useCallback(
    ({ item }: { item: LogbookRow }) =>
      item.kind === 'month' ? (
        <MonthHeader month={item.month} total={item.total} />
      ) : (
        <DiveCard
          dive={item.dive}
          isDeepest={item.isDeepest}
          search={q}
          withYear={withYear}
          unsent={unsentStates.get(item.dive.id) ?? null}
          onOpen={open}
        />
      ),
    [q, withYear, unsentStates, open],
  );

  if (isError) {
    return (
      <Page>
        <Stack.Screen options={headerOptions(true)} />
        <UnreadableLog onRetry={() => void refetch()} />
      </Page>
    );
  }

  if (isUpdateRequired) {
    return (
      <Page>
        <Stack.Screen options={headerOptions(true)} />
        <UpdateRequired changes={changes} onClose={updateNotice.close} />
      </Page>
    );
  }

  const removeFilter = (filter: DivesFilterKey) => {
    isFilterGone.current = true;
    if (filter === 'q') closeSearch();
    else updateQuery(withoutFilter(query, filter));
  };
  const reset = () => {
    isFilterGone.current = true;
    closeSearch();
    setQuery(withoutFilters);
  };
  const apply = (draft: DivesQuery) => {
    // The search may have changed since the draft was opened: it is not of the sheet.
    updateQuery({ ...draft, q: query.q });
    setSheet(null);
  };
  const hasDives = dives.length > 0;
  const hasFab = Platform.OS === 'android' && hasDives && !isSearching;

  return (
    <>
      <Stack.Screen options={headerOptions(!isSearching, hasDives ? addDive : undefined)} />
      {isSearching ? (
        <SearchBar
          value={query.q}
          placeholder={SEARCHED}
          onChange={onSearch}
          onClose={closeSearch}
        />
      ) : null}
      <FlatList
        testID="logbook"
        style={pageStyles.screen}
        contentContainerStyle={[pageStyles.content, hasFab && styles.aboveFab]}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        data={selection.rows}
        keyExtractor={keyOf}
        renderItem={renderRow}
        ListHeaderComponent={
          <>
            {isSearching ? null : (
              <SyncLine
                sync={sync}
                changes={changes}
                onRetry={requestSync}
                onOpen={() => setIsSyncOpen(true)}
              />
            )}
            {isSearching ? null : (
              <LogNotices
                session={session}
                lostChanges={lostChanges}
                mergedSites={mergedSites}
                onLastRead={() => speakFrom(landing.current)}
              />
            )}
            {hasDives ? (
              <>
                {isSearching ? null : (
                  <SearchField
                    placeholder={SEARCHED}
                    spoken="site, plongeur, note"
                    onPress={() => setIsSearching(true)}
                  />
                )}
                <FilterBar
                  query={query}
                  facets={facets}
                  hasShortcuts={!isSearching}
                  onOpen={(section) => setSheet({ section })}
                  onRemove={removeFilter}
                />
                <ResultsLine
                  ref={landing}
                  summary={selection.summary}
                  isSearch={q.trim() !== ''}
                  sort={sort}
                  onSort={() => setSheet({ section: 'sort' })}
                />
              </>
            ) : null}
          </>
        }
        ListEmptyComponent={
          hasDives ? (
            <NoResults
              query={selection.query}
              facets={facets}
              relaxation={selection.relaxation}
              onRemove={removeFilter}
              onReset={reset}
            />
          ) : // Nothing is said to be empty before the first read.
          data === undefined ? undefined : (
            <EmptyLog titleRef={landing} onAdd={addDive} />
          )
        }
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
      {hasFab ? <NewDiveFab onPress={addDive} /> : null}
      <DiveNoticeToast kind="deleted" isRaised={hasFab} />
      {isSyncOpen ? (
        <SyncDetailsSheet
          session={session}
          sync={sync}
          dives={data ?? NO_LOG}
          onSync={requestSync}
          onClose={() => {
            setIsSyncOpen(false);
            // The sheet has just said it.
            if (sync.issue === 'client-outdated') updateNotice.close();
          }}
        />
      ) : null}
      {sheet !== null ? (
        <FiltersSheet
          query={query}
          facets={facets}
          countOf={(draft) => filterDives(dives, draft, new Date()).length}
          initialSection={sheet.section}
          onApply={apply}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </>
  );
}

/** Screen 14. */
function EmptyLog({
  titleRef,
  onAdd,
}: {
  titleRef: Ref<ComponentRef<typeof Text>>;
  onAdd: () => void;
}) {
  return (
    <EmptyState
      titleRef={titleRef}
      icon="logbook"
      title="Ton carnet est vide"
      message="Ajoute ta première plongée. Pas besoin de réseau."
    >
      <Button label="Enregistrer ma première plongée" onPress={onAdd} />
    </EmptyState>
  );
}

/** « + », in the header of iOS only: Android has its floating button (screen 10). */
function headerOptions(headerShown: boolean, onAdd?: () => void): NativeStackNavigationOptions {
  if (Platform.OS !== 'ios') return { headerShown };
  return {
    headerShown,
    unstable_headerRightItems: () =>
      onAdd === undefined
        ? []
        : [
            {
              type: 'button',
              label: 'Nouvelle plongée',
              accessibilityLabel: 'Nouvelle plongée',
              icon: { type: 'sfSymbol', name: iosSymbolOf('add') },
              onPress: onAdd,
            },
          ],
  };
}

const styles = StyleSheet.create({
  /** The last dive can scroll out from under the floating button. */
  aboveFab: { paddingBottom: theme.fab + 2 * theme.space[4] },
});
