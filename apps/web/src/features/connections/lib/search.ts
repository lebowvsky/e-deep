import type { DiverSearchResponse, DiverSearchResult } from '@e-deep/shared';
import { handleErrorOf } from './handle';
import { isThrottled } from './messages';

/** What the « Ajouter par pseudo » card shows under its field. */
export type SearchOutcome =
  | { kind: 'idle' }
  | { kind: 'searching' }
  | { kind: 'found'; result: DiverSearchResult }
  /** Nobody findable: the same answer whatever the reason (unknown, not findable, me, blocked). */
  | { kind: 'none' }
  /** A pseudo that cannot exist (format): said on the field. */
  | { kind: 'invalid' }
  | { kind: 'throttled' }
  | { kind: 'error' };

export interface SearchQueryState {
  data: DiverSearchResponse | undefined;
  error: unknown;
  isFetching: boolean;
}

/** The outcome of the search of `submitted` (`null`: none yet). */
export function searchOutcomeOf(submitted: string | null, query: SearchQueryState): SearchOutcome {
  if (submitted === null) return { kind: 'idle' };
  if (query.isFetching) return { kind: 'searching' };
  if (query.error) {
    if (isThrottled(query.error)) return { kind: 'throttled' };
    if (handleErrorOf(query.error) === 'pattern') return { kind: 'invalid' };
    return { kind: 'error' };
  }
  const result = query.data?.results[0];
  if (result) return { kind: 'found', result };
  return query.data ? { kind: 'none' } : { kind: 'searching' };
}
