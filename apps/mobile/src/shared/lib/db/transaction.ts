import type { SqlConnection } from './connection';

// The last transaction asked of each connection. By connection rather than by caller: two users of
// one database (the sync, the screens reading the log) must not interleave either.
const queues = new WeakMap<SqlConnection, Promise<unknown>>();

// The connections about to close: they take no more transactions.
const closing = new WeakSet<SqlConnection>();

/** A transaction was asked of a connection that is closing (the diver's data is being purged). */
export class ConnectionClosingError extends Error {
  override readonly name = 'ConnectionClosingError';
  constructor() {
    super('The local database is closing');
  }
}

/**
 * Waits for the transactions already asked of `connection`, and refuses any later one: called
 * before closing it, so that a sync still running never writes to a closed database.
 */
export async function endTransactions(connection: SqlConnection): Promise<void> {
  closing.add(connection);
  await queues.get(connection);
}

/** Whether `connection` takes no more transactions. */
export const isClosing = (connection: SqlConnection): boolean => closing.has(connection);

/**
 * Runs `work` in a transaction of `connection`, after those already asked: committed when it
 * resolves, rolled back when it rejects (the rejection is passed on). Must not be nested: the inner
 * call would wait for the outer one for ever. Rejects with `ConnectionClosingError` once the
 * connection is closing.
 *
 * Not expo-sqlite's own: `withTransactionAsync` lets any other query of the connection slip in, and
 * `withExclusiveTransactionAsync` opens a second connection, which SQLCipher cannot read (it never
 * gets `PRAGMA key`).
 */
export function inTransaction<T>(connection: SqlConnection, work: () => Promise<T>): Promise<T> {
  if (closing.has(connection)) return Promise.reject(new ConnectionClosingError());
  const previous = queues.get(connection) ?? Promise.resolve();
  const result = previous.then(() => run(connection, work));
  // The next transaction waits for this one, whatever its outcome.
  queues.set(
    connection,
    result.catch(() => undefined),
  );
  return result;
}

async function run<T>(connection: SqlConnection, work: () => Promise<T>): Promise<T> {
  await connection.execAsync('BEGIN IMMEDIATE;');
  try {
    const result = await work();
    await connection.execAsync('COMMIT;');
    return result;
  } catch (error) {
    // SQLite may have rolled back by itself (full disk): the first failure is the one to report.
    await connection.execAsync('ROLLBACK;').catch(() => undefined);
    throw error;
  }
}
