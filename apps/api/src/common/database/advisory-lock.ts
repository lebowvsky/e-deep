import type { EntityManager } from 'typeorm';
import { normalizeUuid } from '../ids/uuid';

/**
 * Serialises the transactions that write the same client-generated id, even before its row exists
 * (a row lock cannot cover an absent row): the second one waits for the first to commit. Released
 * with the transaction. The key is the normalised id, so two spellings of a UUID share it.
 */
export async function lockIdForTransaction(manager: EntityManager, id: string): Promise<void> {
  await lockKeyForTransaction(manager, normalizeUuid(id));
}

/**
 * Same as `lockIdForTransaction` for any key (e.g. `connection:<a>:<b>` for a pair of divers):
 * the transactions that take the same key run one after the other. Build the key from canonical
 * values only.
 */
export async function lockKeyForTransaction(manager: EntityManager, key: string): Promise<void> {
  await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
}
