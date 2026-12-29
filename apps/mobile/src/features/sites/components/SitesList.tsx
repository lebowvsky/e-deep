import { Stack, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { SectionList, StyleSheet, Text, View } from 'react-native';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { Page, pageStyles } from '@/features/dives/components/Page';
import { UnreadableLog } from '@/features/dives/components/UnreadableLog';
import { DiveNoticeToast } from '@/features/dives/DiveNotice';
import { useCountAnnouncement } from '@/features/dives/hooks/useCountAnnouncement';
import { LOG_ROUTES } from '@/features/dives/logRoutes';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { SearchBar, SearchField } from '@/shared/ui/SearchBar';
import { SectionHeader } from '@/shared/ui/SectionHeader';
import { nativeTextVariant, theme } from '@/theme/theme';

import { findSites, groupByRegion, type LocalSite, type SiteGroup } from '../localSites';
import { foundSites, groupHeader, sitesTotal } from '../siteText';
import { useLocalSiteList } from '../useLocalSiteList';
import { SiteRow } from './SiteRow';

const NO_SITES: LocalSite[] = [];
const SEARCHED = 'Nom du site ou région';
const HIDDEN_HEADER = { headerShown: false } as const;
const SHOWN_HEADER = { headerShown: true } as const;
const keyOf = ({ id }: LocalSite) => id;

/** A group to draw: the sites a search finds have no region above them. */
type Section = Pick<SiteGroup, 'data'> & { group: SiteGroup | null };

export function SitesList({ session }: { session: SignedInSession }) {
  const { data, isError, refetch } = useLocalSiteList(session);
  const sites = data?.sites ?? NO_SITES;
  /** `null`: no search in progress. */
  const [search, setSearch] = useState<string | null>(null);
  const closeSearch = useCallback(() => setSearch(null), []);
  const query = search?.trim() ?? '';
  const isFiltered = query !== '';

  const found = useMemo(
    () => (isFiltered ? findSites(sites, query) : sites),
    [sites, query, isFiltered],
  );
  const sections = useMemo((): Section[] => {
    if (!isFiltered) return groupByRegion(sites).map((group) => ({ data: group.data, group }));
    return found.length === 0 ? [] : [{ data: found, group: null }];
  }, [sites, found, isFiltered]);
  useCountAnnouncement(query, isFiltered ? foundSites(found.length) : sitesTotal(sites).spoken);

  const router = useRouter();
  const open = useCallback(
    (id: string) => router.navigate({ pathname: LOG_ROUTES.sites.site, params: { id } }),
    [router],
  );

  if (isError) {
    return (
      <Page>
        <Stack.Screen options={SHOWN_HEADER} />
        <UnreadableLog onRetry={refetch} />
      </Page>
    );
  }

  const isSearching = search !== null;
  const total = sitesTotal(sites);
  return (
    <>
      <Stack.Screen options={isSearching ? HIDDEN_HEADER : SHOWN_HEADER} />
      {isSearching ? (
        <SearchBar
          value={search}
          placeholder={SEARCHED}
          onChange={setSearch}
          onClose={closeSearch}
        />
      ) : null}
      <SectionList
        testID="sites"
        style={pageStyles.screen}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        sections={sections}
        keyExtractor={keyOf}
        ListHeaderComponent={
          sites.length === 0 ? undefined : (
            <>
              {isSearching ? null : (
                <SearchField
                  placeholder={SEARCHED}
                  spoken="nom du site ou région"
                  onPress={() => setSearch('')}
                />
              )}
              {found.length === 0 ? null : (
                <Text
                  style={styles.total}
                  accessibilityLabel={isFiltered ? undefined : total.spoken}
                >
                  {isFiltered ? foundSites(found.length) : total.text}
                </Text>
              )}
            </>
          )
        }
        renderSectionHeader={({ section: { group } }) =>
          group === null ? null : (
            <View style={styles.header}>
              <SectionHeader {...groupHeader(group)} />
            </View>
          )
        }
        renderItem={({ item, index, section }) => (
          <SiteRow
            site={item}
            // Under its region, only what the title does not say.
            place={
              section.group === null ? item.place : item.region === null ? null : item.locality
            }
            search={query}
            isFirst={index === 0}
            isLast={index === section.data.length - 1}
            onOpen={open}
          />
        )}
        ListEmptyComponent={
          // Nothing is said to be empty before the first read.
          data === undefined ? undefined : sites.length === 0 ? (
            <NoSites onAdd={() => router.navigate('/dives/new')} />
          ) : (
            <EmptyState
              isInList
              icon="search"
              title={foundSites(0)}
              message={`Aucun de tes sites ne correspond à « ${query} ».`}
            >
              <Button variant="plain" label="Effacer la recherche" onPress={() => setSearch('')} />
            </EmptyState>
          )
        }
      />
      <DiveNoticeToast kind="deleted" />
    </>
  );
}

function NoSites({ onAdd }: { onAdd: () => void }) {
  return (
    <EmptyState
      icon="site"
      title="Aucun site pour l’instant"
      message="Tes sites apparaissent ici dès ta première plongée."
    >
      <Button label="Enregistrer ma première plongée" onPress={onAdd} />
    </EmptyState>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: theme.space[4],
    paddingBottom: theme.space[5],
  },
  total: {
    ...nativeTextVariant('secondary'),
    paddingVertical: theme.space[2],
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
  header: {
    paddingTop: theme.space[1],
    paddingBottom: theme.space[3],
  },
});
