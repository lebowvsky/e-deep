import { useQuery } from '@tanstack/react-query';
import { sitesKeys } from '@e-deep/client/contracts';
import { useSitesRepository } from '../repository/useSitesRepository';

export interface UseSiteListOptions {
  /** `false`: nothing is read (a state forced by `?state=`). Default `true`. */
  enabled?: boolean;
}

/**
 * The user's live sites alone (`GET /api/sites`, through the `SitesRepository`), without their
 * statistics: the cache entry that `useSites` (the map) reads too, without the dive log.
 */
export function useSiteList({ enabled = true }: UseSiteListOptions = {}) {
  const repository = useSitesRepository();
  return useQuery({
    queryKey: sitesKeys.list(),
    queryFn: ({ signal }) => repository.list({ signal }),
    enabled,
  });
}
