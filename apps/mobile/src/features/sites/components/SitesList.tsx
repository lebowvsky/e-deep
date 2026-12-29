import { useCallback, useMemo } from 'react';
import { SectionList, StyleSheet, Text, View } from 'react-native';

import { pageStyles } from '@/features/dives/components/Page';
import { useCountAnnouncement } from '@/features/dives/hooks/useCountAnnouncement';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { SearchBar, SearchField } from '@/shared/ui/SearchBar';
import { SectionHeader } from '@/shared/ui/SectionHeader';
import { nativeTextVariant, theme } from '@/theme/theme';

import { findSites, groupByRegion, type LocalSite, type SiteGroup } from '../localSites';
import { foundSites, groupHeader, sitesTotal } from '../siteText';
import { SiteRow } from './SiteRow';

const SEARCHED = 'Nom du site ou région';
const keyOf = ({ id }: LocalSite) => id;

/** A group to draw: the sites a search finds have no region above them. */
type Section = Pick<SiteGroup, 'data'> & { group: SiteGroup | null };

interface SitesListProps {
  /** At least one. */
  sites: LocalSite[];
  /** `null`: no search in progress. */
  search: string | null;
  onSearch: (search: string | null) => void;
  onOpen: (id: string) => void;
}

/** The sites by region, and their search (screen 43). */
export function SitesList({ sites, search, onSearch, onOpen }: SitesListProps) {
  const closeSearch = useCallback(() => onSearch(null), [onSearch]);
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

  const isSearching = search !== null;
  const total = sitesTotal(sites);
  return (
    <>
      {isSearching ? (
        <SearchBar
          value={search}
          placeholder={SEARCHED}
          onChange={onSearch}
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
          <>
            {isSearching ? null : (
              <SearchField
                placeholder={SEARCHED}
                spoken="nom du site ou région"
                onPress={() => onSearch('')}
              />
            )}
            {found.length === 0 ? null : (
              <Text style={styles.total} accessibilityLabel={isFiltered ? undefined : total.spoken}>
                {isFiltered ? foundSites(found.length) : total.text}
              </Text>
            )}
          </>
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
            onOpen={onOpen}
          />
        )}
        ListEmptyComponent={
          <EmptyState
            isInList
            icon="search"
            title={foundSites(0)}
            message={`Aucun de tes sites ne correspond à « ${query} ».`}
          >
            <Button variant="plain" label="Effacer la recherche" onPress={() => onSearch('')} />
          </EmptyState>
        }
      />
    </>
  );
}

/** No site at all, on the map as in the list. */
export function NoSites({ onAdd }: { onAdd: () => void }) {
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
