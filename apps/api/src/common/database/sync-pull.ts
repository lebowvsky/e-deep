import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { toSyncInstant } from '../sync/sync-instant';
import type { PullPage, PulledItem, SyncCursor } from '../sync/sync.types';
import { syncInstantSql } from './sync-instant-sql';

export const DEFAULT_PULL_LIMIT = 500;
export const MAX_PULL_LIMIT = 1_000;

const UPDATED_AT_ALIAS = 'sync_pull_updated_at';
const DELETED_AT_ALIAS = 'sync_pull_deleted_at';

/**
 * Reads one page of a synchronised table, tombstones included, ordered by the cursor
 * `(updated_at, id)`. The caller's query builder carries the ownership filter.
 *
 * `updated_at` and `deleted_at` are read as text, with PostgreSQL's microseconds: a JS `Date` would
 * truncate them, and rows sharing the same millisecond would be returned again or skipped.
 */
export async function pullPage<T extends ObjectLiteral & { id: string }>(
  query: SelectQueryBuilder<T>,
  cursor: SyncCursor | null,
  limit: number = DEFAULT_PULL_LIMIT,
): Promise<PullPage<T>> {
  const alias = query.alias;
  const pageSize = Math.min(Math.max(Math.trunc(limit), 1), MAX_PULL_LIMIT);

  query
    .addSelect(syncInstantSql(`${alias}.updated_at`), UPDATED_AT_ALIAS)
    .addSelect(syncInstantSql(`${alias}.deleted_at`), DELETED_AT_ALIAS)
    .orderBy(`${alias}.updatedAt`, 'ASC')
    .addOrderBy(`${alias}.id`, 'ASC')
    // One extra row tells whether another page exists.
    .limit(pageSize + 1);

  if (cursor !== null) {
    query.andWhere(
      `(${alias}.updated_at, ${alias}.id) > (CAST(:cursorUpdatedAt AS timestamptz), CAST(:cursorId AS uuid))`,
      { cursorUpdatedAt: cursor.updatedAt, cursorId: cursor.id },
    );
  }

  // Without joins, raw rows and entities are aligned one to one.
  const { entities, raw } = await query.getRawAndEntities<Record<string, unknown>>();
  const items = entities
    .slice(0, pageSize)
    .map((value, index): PulledItem<T> => toPulledItem(value, raw[index]));
  const last = items.at(-1);
  const lastCursor = last === undefined ? null : { updatedAt: last.updatedAt, id: last.value.id };

  return {
    items,
    nextCursor: entities.length > pageSize ? lastCursor : null,
    lastCursor,
  };
}

function toPulledItem<T>(value: T, raw: Record<string, unknown> | undefined): PulledItem<T> {
  const updatedAt = raw?.[UPDATED_AT_ALIAS];
  const deletedAt = raw?.[DELETED_AT_ALIAS];
  if (typeof updatedAt !== 'string' || (deletedAt !== null && typeof deletedAt !== 'string')) {
    throw new Error('Pulled row without its instants');
  }
  return {
    value,
    updatedAt: toSyncInstant(updatedAt),
    deletedAt: deletedAt === null ? null : toSyncInstant(deletedAt),
  };
}
