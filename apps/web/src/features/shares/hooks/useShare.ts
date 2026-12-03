import type { SharePrefill } from '@e-deep/shared';
import { useQuery } from '@tanstack/react-query';
import { useApiClient } from '@/shared/hooks/useApiClient';
import { fetchShare } from '../api/sharesApi';
import { sharesKeys } from '../api/queryKeys';
import { isShareNotFound } from '../lib/messages';

export type ShareState =
  | { status: 'loading' }
  /** Unknown, already answered, or its dive deleted: one neutral state for all. */
  | { status: 'not-found' }
  | { status: 'error'; retry: () => void }
  | { status: 'ready'; prefill: SharePrefill };

/** `GET /api/shares/:id`: what pre-fills the form of `/dives/new?share=`. */
export function useShare(id: string): ShareState {
  const client = useApiClient();
  const query = useQuery({
    queryKey: sharesKeys.detail(id),
    queryFn: ({ signal }) => fetchShare(client, id, { signal }),
  });
  // Answered or gone since it was cached: never a form for it.
  if (query.isError && isShareNotFound(query.error)) return { status: 'not-found' };
  if (query.data) return { status: 'ready', prefill: query.data };
  if (query.isError && !query.isFetching) {
    return isShareNotFound(query.error)
      ? { status: 'not-found' }
      : { status: 'error', retry: () => void query.refetch() };
  }
  return { status: 'loading' };
}
