import type { NotificationCountResponse } from '@e-deep/shared';
import { useQuery } from '@tanstack/react-query';
import { useApiClient } from '@/shared/hooks/useApiClient';
import { notificationCountQueryOptions } from '../api/notificationsApi';

export interface NotificationsCount extends NotificationCountResponse {
  /** What the bell shows: the proposals and the connection requests (D81). */
  total: number;
}

const withTotal = (count: NotificationCountResponse): NotificationsCount => ({
  ...count,
  total: count.proposals + count.connectionRequests,
});

/**
 * The bell's count, `null` while unknown (loading, failed): the bell then shows no badge rather
 * than a guess. One cache entry for the bell, the navigation, the announcer and `/notifications`.
 */
export function useNotificationsCount(): NotificationsCount | null {
  const client = useApiClient();
  const { data } = useQuery({ ...notificationCountQueryOptions(client), select: withTotal });
  return data ?? null;
}
