// The dashboard (`GET /dashboard`): read by the dashboard page. Its cache key is shared: the
// writes on the sites mark it stale (`useSiteCommands`), without importing the dashboard feature.
// The contract check and the key are in `@e-deep/client/contracts`.
import { queryOptions } from '@tanstack/react-query';
import { dashboardKeys, fetchDashboard } from '@e-deep/client/contracts';
import type { ApiClient } from '@e-deep/client/http';

/** The one way to query the dashboard: every reader shares the cache entry. */
export function dashboardQueryOptions(client: ApiClient) {
  return queryOptions({
    queryKey: dashboardKeys.all,
    queryFn: ({ signal }) => fetchDashboard(client, { signal }),
  });
}
