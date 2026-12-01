import type { EntityManager } from 'typeorm';
import { queryRows } from '../../common/database/query-rows';
import { ShareUnavailableError } from '../../common/errors/domain-errors';
import { isSameUuid } from '../../common/ids/uuid';
import type { ShareStatus } from '@e-deep/shared';

/** A proposal locked for its acceptance, with the state of its source event. */
export interface LockedShare {
  readonly id: string;
  readonly recipientId: string;
  readonly status: ShareStatus;
  readonly resultEventId: string | null;
  readonly sourceLive: boolean;
}

interface LockedShareRow {
  id: string;
  recipient_id: string;
  status: ShareStatus;
  result_event_id: string | null;
  source_live: boolean;
}

/**
 * The proposal `shareId`, locked until the end of the transaction (two acceptances of the same
 * proposal run one after the other), or `null` when it does not exist.
 */
export async function lockShareIn(
  manager: EntityManager,
  shareId: string,
): Promise<LockedShare | null> {
  const [row] = await queryRows<LockedShareRow>(
    manager,
    `SELECT s.id, s.recipient_id, s.status, s.result_event_id, e.deleted_at IS NULL AS source_live
       FROM dive_shares s
       JOIN dive_events e ON e.id = s.source_event_id
      WHERE s.id = $1
        FOR UPDATE OF s`,
    [shareId],
  );
  return row === undefined
    ? null
    : {
        id: row.id,
        recipientId: row.recipient_id,
        status: row.status,
        resultEventId: row.result_event_id,
        sourceLive: row.source_live,
      };
}

/**
 * A new dive may accept `share` (D80, RG-54): the recipient's, still pending, its source alive.
 *
 * @throws {ShareUnavailableError} in every other case, indistinguishably.
 */
export function assertAcceptable(share: LockedShare | null, recipientId: string): LockedShare {
  if (
    share === null ||
    !isSameUuid(share.recipientId, recipientId) ||
    share.status !== 'pending' ||
    !share.sourceLive
  ) {
    throw new ShareUnavailableError();
  }
  return share;
}

/**
 * A replayed creation (D29) may only name the proposal it already accepted into this very dive.
 *
 * @throws {ShareUnavailableError} otherwise.
 */
export function assertAcceptedInto(
  share: LockedShare | null,
  recipientId: string,
  eventId: string,
): void {
  if (
    share === null ||
    !isSameUuid(share.recipientId, recipientId) ||
    share.status !== 'accepted' ||
    share.resultEventId === null ||
    !isSameUuid(share.resultEventId, eventId)
  ) {
    throw new ShareUnavailableError();
  }
}

/** Marks the proposal accepted into `eventId`, in the transaction that created that dive. */
export async function acceptShareIn(
  manager: EntityManager,
  shareId: string,
  eventId: string,
): Promise<void> {
  await manager.query(
    `UPDATE dive_shares SET status = 'accepted', responded_at = now(), result_event_id = $2
      WHERE id = $1`,
    [shareId, eventId],
  );
}
