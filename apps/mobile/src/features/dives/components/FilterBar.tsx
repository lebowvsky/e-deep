import {
  activeFilterKeys,
  describeFilter,
  FILTER_TITLES,
  type DivesFacets,
  type DivesFilterKey,
  type DivesQuery,
} from '@e-deep/client/dives';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Chip, ChipGroup, RemovableChip } from '@/shared/ui/Chip';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { SheetSection } from './FiltersSheet';

interface FilterBarProps {
  query: DivesQuery;
  facets: DivesFacets;
  /** Not during a search, which leaves the room to its results. */
  hasShortcuts: boolean;
  onOpen: (section?: SheetSection) => void;
  onRemove: (filter: DivesFilterKey) => void;
}

const SHORTCUTS = ['period', 'regions', 'depth', 'gases'] as const;

/** The filters: shortcuts to the sheet (screen 10), or those that apply, removable (screen 13). */
export function FilterBar({ query, facets, hasShortcuts, onOpen, onRemove }: FilterBarProps) {
  // The search has its own bar.
  const active = activeFilterKeys(query).filter((key) => key !== 'q');

  if (active.length === 0) {
    if (!hasShortcuts) return null;
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={styles.scroller}
        contentContainerStyle={styles.shortcuts}
      >
        <Chip
          label="Filtres"
          leading={<Icon name="filters" size={theme.iconSize.lg} />}
          onPress={() => onOpen()}
        />
        {SHORTCUTS.map((key) => (
          <Chip key={key} label={FILTER_TITLES[key]} onPress={() => onOpen(key)} />
        ))}
      </ScrollView>
    );
  }
  return (
    <ChipGroup>
      <Chip
        active
        label="Filtres"
        spoken={`Filtres, ${active.length} ${active.length > 1 ? 'actifs' : 'actif'}`}
        leading={<Icon name="filters" size={theme.iconSize.lg} color={theme.color.accent} />}
        trailing={
          <View style={styles.count}>
            <Text style={styles.countLabel}>{active.length}</Text>
          </View>
        }
        onPress={() => onOpen()}
      />
      {active.map((key) => {
        const { label } = describeFilter(query, key, facets);
        return (
          <RemovableChip
            key={key}
            label={label}
            removeLabel={`Retirer le filtre ${label}`}
            onRemove={() => onRemove(key)}
          />
        );
      })}
    </ChipGroup>
  );
}

const styles = StyleSheet.create({
  // From edge to edge of the screen: the last chip shows that the row scrolls.
  scroller: {
    marginHorizontal: -theme.space[4],
  },
  shortcuts: {
    alignItems: 'center',
    gap: theme.space[2],
    minHeight: theme.hitTarget,
    paddingHorizontal: theme.space[4],
  },
  count: {
    alignItems: 'center',
    minWidth: theme.space[5],
    paddingHorizontal: theme.space[1],
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.accent,
  },
  countLabel: {
    ...nativeTextVariant('badge'),
    color: theme.color.accentInk,
    fontVariant: ['tabular-nums'],
  },
});
