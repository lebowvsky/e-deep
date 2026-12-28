import {
  describeFilter,
  type DivesFacets,
  type DivesFilterKey,
  type DivesQuery,
  type Relaxation,
} from '@e-deep/client/dives';
import { formatDiveCount } from '@e-deep/client/format';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { theme } from '@/theme/theme';

interface NoResultsProps {
  query: DivesQuery;
  facets: DivesFacets;
  /** The filter whose removal brings back the most dives; `null` when none does alone. */
  relaxation: Relaxation | null;
  onRemove: (filter: DivesFilterKey) => void;
  onReset: () => void;
}

/** Screen 13: no dive matches; the most useful way out first. */
export function NoResults({ query, facets, relaxation, onRemove, onReset }: NoResultsProps) {
  return (
    <EmptyState isInList icon="search" title="Aucune plongée trouvée" message={messageOf()}>
      <View style={styles.actions}>
        {relaxation !== null ? (
          <Button
            label={`Retirer ${relaxation.filter === 'q' ? 'la recherche' : 'ce filtre'} · ${formatDiveCount(relaxation.total)}`}
            onPress={() => onRemove(relaxation.filter)}
          />
        ) : null}
        <Button
          variant={relaxation === null ? 'primary' : 'plain'}
          label="Tout réinitialiser"
          onPress={onReset}
        />
      </View>
    </EmptyState>
  );

  function messageOf(): string {
    if (relaxation === null) {
      return 'Aucun filtre ne suffit à lui seul : élargis la recherche ou repars de zéro.';
    }
    const { filter, total } = relaxation;
    const { label, value } = describeFilter(query, filter, facets);
    return filter === 'q'
      ? `Sans la recherche ${value}, tu en retrouves ${total}.`
      : `Sans le filtre « ${label} », tu en retrouves ${total}.`;
  }
}

const styles = StyleSheet.create({
  actions: {
    gap: theme.space[3],
  },
});
