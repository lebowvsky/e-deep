import { useQuery } from '@tanstack/react-query';
import { useApiClient } from '@/shared/hooks/useApiClient';
import { fetchShares } from '../api/sharesApi';
import { sharesKeys } from '../api/queryKeys';

export interface UseSharesOptions {
  /** `false` while a dev `?state=` shows mocks instead. Default `true`. */
  enabled?: boolean;
}

/** `GET /api/shares`: the pending proposals. */
export function useShares({ enabled = true }: UseSharesOptions = {}) {
  const client = useApiClient();
  return useQuery({
    queryKey: sharesKeys.list(),
    queryFn: ({ signal }) => fetchShares(client, { signal }),
    enabled,
    // The bell's policy: a proposal arrives from another diver, behind the user's back; read again
    // when the tab comes back, once stale (60 s).
    refetchOnWindowFocus: true,
  });
}
