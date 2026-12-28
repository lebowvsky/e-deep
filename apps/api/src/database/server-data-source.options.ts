import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import type { DatabaseEnvironment } from '../config/environment';
import { buildDataSourceOptions, type PostgresDataSourceOptions } from './database.options';

/**
 * PostgreSQL session timeouts of the Nest HTTP server's connections, in milliseconds (sent by
 * node-postgres as startup parameters).
 *
 * - `statement_timeout`: 15 s. A single statement never needs that long on this schema, and past
 *   the clients' own timeouts (10 s by default, 30 s for a sync request, which runs several
 *   statements, each bounded on its own) nobody waits for the answer any more. A runaway statement
 *   or a lock wait is cancelled (SQLSTATE 57014, a generic 500) instead of holding a pooled
 *   connection.
 * - `idle_in_transaction_session_timeout`: 30 s. A transaction left open between two statements
 *   (a bug, a stalled handler) is ended by the server and its locks released.
 *
 * Server only, never on the database role: the same role runs the migrations at deploy, the purge,
 * the `account:*` commands and pg_dump / pg_restore, which must keep running without a limit. They
 * open their connections from `buildDataSourceOptions` alone.
 */
export const SERVER_SESSION_TIMEOUTS = {
  statement_timeout: 15_000,
  idle_in_transaction_session_timeout: 30_000,
} as const;

/** The connection options of the Nest app (`DatabaseModule`): the shared ones plus the timeouts. */
export function buildServerDataSourceOptions(
  environment: DatabaseEnvironment,
): TypeOrmModuleOptions {
  return {
    ...withServerSessionTimeouts(buildDataSourceOptions(environment)),
    // Entities registered through `TypeOrmModule.forFeature()` are picked up automatically.
    autoLoadEntities: true,
  };
}

/**
 * Adds the session timeouts to the node-postgres client config (`extra`, passed through as is by
 * TypeORM to `pg.Pool`), keeping any key the shared options already put there.
 */
export function withServerSessionTimeouts(
  options: PostgresDataSourceOptions,
): PostgresDataSourceOptions {
  const shared: unknown = options.extra;
  const extra: object = typeof shared === 'object' && shared !== null ? shared : {};
  return { ...options, extra: { ...extra, ...SERVER_SESSION_TIMEOUTS } };
}
