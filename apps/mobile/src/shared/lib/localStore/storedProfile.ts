// The signed-in diver's profile, kept in their encrypted database only (D56).
import type { SqlConnection } from '../db/connection';
import { inTransaction } from '../db/transaction';
import { jsonOf, MalformedLocalRowError } from './rows';

/**
 * The stored profile, `null` without one, or when it no longer reads as `guard` expects (written by
 * an older version of the app): the API gives it again.
 */
export function readStoredProfile<T>(
  connection: SqlConnection,
  guard: (value: unknown) => value is T,
): Promise<T | null> {
  return inTransaction(connection, async () => {
    const row = await connection.getFirstAsync('SELECT record FROM profile WHERE id = 1', []);
    if (row === null) return null;
    try {
      return jsonOf(row, 'record', guard);
    } catch (error) {
      if (error instanceof MalformedLocalRowError) return null;
      throw error;
    }
  });
}

/** Replaces the stored profile. `profile` is stored whole: pass only what the app needs offline. */
export function writeStoredProfile(connection: SqlConnection, profile: object): Promise<void> {
  return inTransaction(connection, async () => {
    await connection.runAsync(
      'INSERT INTO profile (id, record) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET record = excluded.record',
      [JSON.stringify(profile)],
    );
  });
}
