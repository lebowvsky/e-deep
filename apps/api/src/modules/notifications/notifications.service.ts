import type { NotificationCountResponse } from '@e-deep/shared';
import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { queryRows } from '../../common/database/query-rows';

/**
 * Pending proposals received by `$1` whose source event is alive: the rule of `GET /api/shares`
 * (D80), read through `idx_dive_shares__recipient_id_created_at_pending`.
 */
const PENDING_PROPOSALS_SQL = `
  SELECT count(*)::int AS count
    FROM dive_shares s
    JOIN dive_events e ON e.id = s.source_event_id AND e.deleted_at IS NULL
   WHERE s.recipient_id = $1 AND s.status = 'pending'`;

/**
 * Pending connection requests received by `$1` (asked by the other diver), without a block either
 * way (RG-48: blocking already breaks the connection, the filter keeps the rule on its own), read
 * through `pk_diver_connections` and `idx_diver_connections__diver_b_id`.
 */
const RECEIVED_REQUESTS_SQL = `
  SELECT count(*)::int AS count
    FROM diver_connections c
   WHERE (c.diver_a_id = $1 OR c.diver_b_id = $1)
     AND c.status = 'pending'
     AND c.requested_by_id <> $1
     AND NOT EXISTS (
       SELECT 1 FROM diver_blocks b
        WHERE (b.blocker_id = c.diver_a_id AND b.blocked_id = c.diver_b_id)
           OR (b.blocker_id = c.diver_b_id AND b.blocked_id = c.diver_a_id)
     )`;

/**
 * The bell's single counter (D81): pending dive proposals and connection requests received. Reads
 * both tables in SQL, without any service of the `connections` or `dive-shares` features, so that
 * neither depends on the other. Nothing is logged.
 */
@Injectable()
export class NotificationsService {
  constructor(private readonly dataSource: DataSource) {}

  /** `GET /api/notifications/count`: both counts from one snapshot (`REPEATABLE READ`, as D23). */
  count(diverId: string): Promise<NotificationCountResponse> {
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      // Sequential: the queries share the transaction's single connection.
      const proposals = await countIn(manager, PENDING_PROPOSALS_SQL, diverId);
      const connectionRequests = await countIn(manager, RECEIVED_REQUESTS_SQL, diverId);
      return { proposals, connectionRequests };
    });
  }
}

async function countIn(manager: EntityManager, sql: string, diverId: string): Promise<number> {
  const [row] = await queryRows<{ count: number }>(manager, sql, [diverId]);
  return row?.count ?? 0;
}
