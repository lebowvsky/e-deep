/**
 * Response body of `GET /api/notifications/count` (D81): what the bell counts. The badge shows the
 * sum; the `/notifications` banner of connection requests reads `connectionRequests`.
 */
export interface NotificationCountResponse {
  /** Pending dive proposals received whose source event is alive (same rule as `GET /api/shares`). */
  proposals: number;
  /** Pending connection requests received (sent by the other diver), without a block either way. */
  connectionRequests: number;
}
