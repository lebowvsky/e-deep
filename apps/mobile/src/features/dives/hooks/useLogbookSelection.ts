import {
  computeFacets,
  DEFAULT_QUERY,
  filterDives,
  findRelaxation,
  sortDives,
  summarize,
  updateDivesQuery,
  type DivesQuery,
  type LoggedDive,
} from '@e-deep/client/dives';
import { useDeferredValue, useMemo, useState } from 'react';

import { toLogbookRows } from '../logbookRows';

/**
 * The search, filters and sort of the log, and what they leave of it: the rules of the web
 * (`@e-deep/client/dives`), without its pages. Kept in memory while the diver is signed in.
 */
export function useLogbookSelection(dives: readonly LoggedDive[]) {
  const [query, setQuery] = useState(DEFAULT_QUERY);
  // The typing stays ahead of a long list.
  const applied = useDeferredValue(query);

  const facets = useMemo(() => computeFacets(dives), [dives]);
  const recordDepthM = useMemo(() => summarize(dives).maxDepthM, [dives]);
  const selection = useMemo(() => {
    const now = new Date();
    const selected = sortDives(filterDives(dives, applied, now), applied.sort);
    const summary = summarize(selected);
    return {
      query: applied,
      summary,
      rows: toLogbookRows({
        dives: selected,
        sort: applied.sort,
        byMonth: summary.byMonth,
        recordDepthM,
      }),
      relaxation: selected.length === 0 ? findRelaxation(dives, applied, now) : null,
    };
  }, [dives, applied, recordDepthM]);

  return {
    query,
    setQuery,
    updateQuery: (patch: Partial<DivesQuery>) =>
      setQuery((current) => updateDivesQuery(current, patch)),
    facets,
    selection,
  };
}
