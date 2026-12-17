import type { EntityManager } from 'typeorm';
import { queryRows } from './query-rows';

/**
 * A new UUIDv7 drawn by PostgreSQL 18 (`uuidv7()`, RFC 9562), for an id the server decides (D-45):
 * the same generator as the column defaults, with no copy of the algorithm in the API. Within the
 * caller's transaction, so that it costs no extra connection.
 */
export async function drawUuidV7In(manager: EntityManager): Promise<string> {
  const [row] = await queryRows<{ id: string }>(manager, 'SELECT uuidv7()::text AS id');
  if (row === undefined) {
    throw new Error('uuidv7() returned no row');
  }
  return row.id;
}
