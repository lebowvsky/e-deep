// The dive log selection state (`DivesQuery`): defaults, changes, active filters. Reading it from and
// writing it to a URL is each app's (the web: `features/dives/lib/divesSearchParams.ts`).
import type { DivesFilterKey, DivesQuery } from './types';

export const DEFAULT_QUERY: DivesQuery = {
  q: '',
  period: 'all',
  regions: [],
  depthMin: null,
  depthMax: null,
  gases: [],
  with: [],
  site: null,
  sort: '-date',
  page: 1,
  size: 10,
};

/**
 * Applies a change to the query. Any change other than the page itself sends back to page 1: the
 * selection changed, the old page number means nothing any more.
 */
export function updateDivesQuery(query: DivesQuery, patch: Partial<DivesQuery>): DivesQuery {
  const next = { ...query, ...patch };
  const onlyPage = Object.keys(patch).every((key) => key === 'page');
  return onlyPage ? next : { ...next, page: 1 };
}

/** Filters currently applied, in display order. */
export function activeFilterKeys(query: DivesQuery): DivesFilterKey[] {
  const active: Record<DivesFilterKey, boolean> = {
    q: query.q.trim() !== '',
    period: query.period !== 'all',
    regions: query.regions.length > 0,
    depth: query.depthMin !== null || query.depthMax !== null,
    gases: query.gases.length > 0,
    with: query.with.length > 0,
    site: query.site !== null,
  };
  return (Object.keys(active) as DivesFilterKey[]).filter((key) => active[key]);
}

/** The query without one filter (sort and page size kept, back to page 1). */
export function withoutFilter(query: DivesQuery, key: DivesFilterKey): DivesQuery {
  const reset: Record<DivesFilterKey, Partial<DivesQuery>> = {
    q: { q: '' },
    period: { period: 'all' },
    regions: { regions: [] },
    depth: { depthMin: null, depthMax: null },
    gases: { gases: [] },
    with: { with: [] },
    site: { site: null },
  };
  return updateDivesQuery(query, reset[key]);
}

/** The query without any filter (« Tout réinitialiser »): sort and page size kept. */
export function withoutFilters(query: DivesQuery): DivesQuery {
  return { ...DEFAULT_QUERY, sort: query.sort, size: query.size };
}
