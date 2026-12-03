/**
 * `GET /api/notifications/count` (D81): the bell's count. Shared by the screens whose writes change
 * it (a connection request answered, a connection removed or blocked) and, at lot 4, the bell.
 */
export const NOTIFICATIONS_COUNT_QUERY_KEY = ['notifications', 'count'] as const;
