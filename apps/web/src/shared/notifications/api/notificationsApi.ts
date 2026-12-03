// `GET /api/notifications/count` (D81): what the bell counts, in one call.
import type { NotificationCountResponse } from '@e-deep/shared';
import { queryOptions } from '@tanstack/react-query';
import type { ApiClient, RequestOptions } from '@/shared/lib/apiClient';
import { isNumber, isRecord } from '@/shared/lib/guards';
import { NOTIFICATIONS_COUNT_QUERY_KEY } from '../queryKeys';

const isCount = (value: unknown): value is number =>
  isNumber(value) && Number.isInteger(value) && value >= 0;

export function isNotificationCountResponse(value: unknown): value is NotificationCountResponse {
  return isRecord(value) && isCount(value.proposals) && isCount(value.connectionRequests);
}

export function fetchNotificationCount(
  client: ApiClient,
  options?: RequestOptions,
): Promise<NotificationCountResponse> {
  return client.get('notifications/count', isNotificationCountResponse, options);
}

/** Read again after 60 s when the tab comes back, and after the writes that change it: no polling. */
const COUNT_STALE_TIME_MS = 60_000;

export const notificationCountQueryOptions = (client: ApiClient) =>
  queryOptions({
    queryKey: NOTIFICATIONS_COUNT_QUERY_KEY,
    queryFn: ({ signal }) => fetchNotificationCount(client, { signal }),
    staleTime: COUNT_STALE_TIME_MS,
    // Read again on focus (the default is off), as the list of the proposals: a proposal or a
    // request arrives from another diver, behind the user's back.
    refetchOnWindowFocus: true,
  });
