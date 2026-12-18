import type { EntityManager, EntityTarget, ObjectLiteral } from 'typeorm';
import { isStaleRestore } from '../sync/sync-rules';
import { toSyncInstant, type SyncInstant } from '../sync/sync-instant';
import type { SyncedWrite } from '../sync/sync.types';
import { queryRows } from './query-rows';
import { quoteIdentifier } from './quote-identifier';

/**
 * SQL rendering of a `timestamptz` column as a `SyncInstant` (UTC, microseconds): the one format of
 * the pull cursor and of the conflict checks (D-40, D-41). `column` is SQL written by the caller,
 * never a value.
 */
export function syncInstantSql(column: string): string {
  return `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
}

/**
 * The `updated_at` of the row `id` of `target`, at the microsecond (an entity reads it as a `Date`,
 * truncated to the millisecond). Call it on a row the transaction has locked, so that the value is
 * the one of the row the write is about to replace.
 *
 * @throws {Error} when the row does not exist.
 */
export async function readUpdatedAtIn<T extends ObjectLiteral>(
  manager: EntityManager,
  target: EntityTarget<T>,
  id: string,
): Promise<SyncInstant> {
  const { tableName } = manager.connection.getMetadata(target);
  const [row] = await queryRows<{ updated_at: string }>(
    manager,
    `SELECT ${syncInstantSql('updated_at')} AS updated_at FROM ${quoteIdentifier(tableName)} WHERE id = $1`,
    [id],
  );
  if (row === undefined) {
    throw new Error('Row not found');
  }
  return toSyncInstant(row.updated_at);
}

/**
 * `isStaleRestore` on a row of `target` locked by the transaction. Only a live write onto a
 * tombstone can be stale: the microsecond `updated_at` is read then only, so the common writes
 * (live onto live, or a tombstone) cost no extra query.
 */
export async function isStaleRestoreIn<T extends ObjectLiteral>(
  manager: EntityManager,
  target: EntityTarget<T>,
  row: { readonly id: string; readonly deletedAt: Date | null },
  write: SyncedWrite,
): Promise<boolean> {
  if (row.deletedAt === null || write.deleted) {
    return false;
  }
  const updatedAt = await readUpdatedAtIn(manager, target, row.id);
  return isStaleRestore({ updatedAt, deletedAt: row.deletedAt }, write);
}
