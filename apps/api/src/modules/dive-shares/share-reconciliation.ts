import type { EntityManager } from 'typeorm';
import { canonicalUuids } from '../../common/ids/uuid';
import { queryRows } from '../../common/database/query-rows';

/**
 * Who should receive a proposal of the creator's dive `$2` (RG-51), in one query: the divers linked
 * to the live contacts of its live dive team, with an accepted connection and no block either way.
 * Minus, for a dive recorded from a proposal, the creator of its source event and the other
 * recipients of that source: they already have it. Nobody when the dive is deleted.
 */
const WANTED_RECIPIENTS = `
  SELECT DISTINCT b.linked_diver_id AS recipient_id
    FROM dive_participations p
    JOIN dive_events e ON e.id = p.dive_event_id AND e.deleted_at IS NULL
    JOIN dive_buddies db ON db.owner_id = p.diver_id AND db.participation_id = p.id
    JOIN buddies b ON b.owner_id = db.owner_id AND b.id = db.buddy_id
   WHERE p.diver_id = $1 AND p.dive_event_id = $2 AND p.deleted_at IS NULL
     AND b.deleted_at IS NULL AND b.linked_diver_id IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM diver_connections c
        WHERE c.status = 'accepted'
          AND c.diver_a_id = LEAST($1::uuid, b.linked_diver_id)
          AND c.diver_b_id = GREATEST($1::uuid, b.linked_diver_id)
     )
     AND NOT EXISTS (
       SELECT 1 FROM diver_blocks k
        WHERE (k.blocker_id = $1 AND k.blocked_id = b.linked_diver_id)
           OR (k.blocker_id = b.linked_diver_id AND k.blocked_id = $1)
     )
     AND b.linked_diver_id NOT IN (
       SELECT se.creator_id
         FROM dive_shares s JOIN dive_events se ON se.id = s.source_event_id
        WHERE s.result_event_id = $2
       UNION ALL
       SELECT o.recipient_id
         FROM dive_shares s JOIN dive_shares o ON o.source_event_id = s.source_event_id
        WHERE s.result_event_id = $2
     )`;

/**
 * RG-51, inside the transaction that writes the dive (after its dive team): inserts the missing
 * proposals as `pending` and deletes the pending ones nobody wants any more. An accepted or
 * declined proposal is never touched, so a refusal is never proposed again. Three set-based
 * queries, whatever the size of the team; the rows are inserted in canonical order (no deadlock
 * between two writes of the same dive, already serialised by the event's row lock).
 */
export async function reconcileSharesIn(
  manager: EntityManager,
  creatorId: string,
  eventId: string,
): Promise<void> {
  const rows = await queryRows<{ recipient_id: string }>(manager, WANTED_RECIPIENTS, [
    creatorId,
    eventId,
  ]);
  const wanted = canonicalUuids(rows.map((row) => row.recipient_id));
  if (wanted.length > 0) {
    await manager.query(
      `INSERT INTO dive_shares (source_event_id, recipient_id, status)
       SELECT $1, recipient_id, 'pending' FROM unnest($2::uuid[]) AS recipient_id ORDER BY recipient_id
       ON CONFLICT (source_event_id, recipient_id) DO NOTHING`,
      [eventId, wanted],
    );
  }
  await manager.query(
    `DELETE FROM dive_shares
      WHERE source_event_id = $1 AND status = 'pending' AND NOT (recipient_id = ANY($2::uuid[]))`,
    [eventId, wanted],
  );
}
