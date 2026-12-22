import { DatabaseSync } from 'node:sqlite';

import type { SqlConnection } from '@/shared/lib/db/connection';

/**
 * A database in memory on Node's own SQLite, behind the port expo-sqlite fills in the app: the same
 * SQL runs for real under Jest. SQLCipher itself is only there on a device.
 */
export function openNodeConnection(): SqlConnection & { close: () => void } {
  const database = new DatabaseSync(':memory:');
  // A failure must reject, as expo-sqlite does, not throw: `then` turns one into the other.
  const later = <T>(access: () => T): Promise<T> => Promise.resolve().then(access);
  return {
    execAsync: (sql) => later(() => database.exec(sql)),
    runAsync: (sql, params) =>
      later(() => ({ changes: Number(database.prepare(sql).run(...params).changes) })),
    getFirstAsync: (sql, params) => later(() => database.prepare(sql).get(...params) ?? null),
    getAllAsync: (sql, params) => later(() => database.prepare(sql).all(...params)),
    close: () => database.close(),
  };
}
