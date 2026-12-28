import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useLinkedBuddyIds } from '@/shared/buddies/hooks/useBuddies';
import { diveLogQueryOptions } from '@/shared/diveLog/diveLogApi';
import { useApiClient } from '@/shared/hooks/useApiClient';
import { useSites } from '@/shared/sites/hooks/useSites';
import { toDiveLog, type DiveLogOwner } from '../api/divesApi';
import type { LoggedDive } from '@e-deep/client/dives';
import { buildDiveFormSources, type DiveFormSources } from '@e-deep/client/dive-form';

export type DiveFormSourcesState =
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | { status: 'ready'; log: LoggedDive[]; sources: DiveFormSources };

/**
 * The lists of the form (sites, divers met, next number…), from the user's sites (`useSites`:
 * `GET /api/sites` and the log) and the log (`GET /dives`, the cache entry of « Mes plongées »),
 * and the contacts linked to a connection (`GET /api/buddies`).
 * The form waits for them: the next number and the duplicate warning need the whole log.
 */
export function useDiveFormSources(owner: DiveLogOwner): DiveFormSourcesState {
  const client = useApiClient();
  const sites = useSites();
  // The same cache entry as `useSites`: it settles with it, its errors are reported by it.
  const { data } = useQuery(diveLogQueryOptions(client));
  const log = useMemo(() => (data ? toDiveLog(data, owner) : null), [data, owner]);
  const entries = sites.status === 'ready' ? sites.entries : null;
  // Not waited for: the « E-Deep » badges appear once the contacts are read.
  const linkedBuddyIds = useLinkedBuddyIds();
  const sources = useMemo(
    () => (log && entries ? buildDiveFormSources(log, entries, linkedBuddyIds) : null),
    [log, entries, linkedBuddyIds],
  );

  if (log && sources) return { status: 'ready', log, sources };
  if (sites.status === 'error') return sites;
  return { status: 'loading' };
}
