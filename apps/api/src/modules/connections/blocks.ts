import type { EntityManager } from 'typeorm';
import { queryRows } from '../../common/database/query-rows';

/** Whether `first` blocked `second` or `second` blocked `first` (RG-48: a block acts both ways). */
export async function isBlockedEitherWayIn(
  manager: EntityManager,
  first: string,
  second: string,
): Promise<boolean> {
  const [row] = await queryRows<{ blocked: boolean }>(
    manager,
    `SELECT EXISTS (
       SELECT 1 FROM diver_blocks
        WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)
     ) AS blocked`,
    [first, second],
  );
  return row?.blocked === true;
}
