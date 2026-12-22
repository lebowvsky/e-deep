/** A value SQLite binds to a `?`. */
export type SqlValue = string | number | null;

/**
 * What the local store and the migrations ask of the open database: a structural part of
 * expo-sqlite's `SQLiteDatabase` (the tests run the same SQL on Node's own SQLite). Rows come back
 * as `unknown` and are checked by who reads them.
 */
export interface SqlConnection {
  /** Runs every statement of `sql`; no bound value. */
  execAsync(sql: string): Promise<void>;
  /** Runs one statement; `changes`: the rows it wrote. */
  runAsync(sql: string, params: SqlValue[]): Promise<{ changes: number }>;
  getFirstAsync(sql: string, params: SqlValue[]): Promise<unknown>;
  getAllAsync(sql: string, params: SqlValue[]): Promise<unknown[]>;
}
