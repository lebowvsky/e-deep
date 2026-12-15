// The dive log (`GET /dives`), read by the dive pages and by the sites: one cache entry. The
// contract check and the keys are in `@e-deep/client/contracts`.
import { queryOptions } from '@tanstack/react-query';
import { divesKeys, fetchDiveLog } from '@e-deep/client/contracts';
import type { ApiClient } from '@e-deep/client/http';

/** The one way to query the log: every reader shares the cache entry and its contract check. */
export function diveLogQueryOptions(client: ApiClient) {
  return queryOptions({
    queryKey: divesKeys.log(),
    queryFn: ({ signal }) => fetchDiveLog(client, { signal }),
  });
}
