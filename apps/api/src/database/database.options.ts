import { join } from 'node:path';
import type { DataSourceOptions } from 'typeorm';
import type { DatabaseEnvironment } from '../config/environment';

export type PostgresDataSourceOptions = Extract<DataSourceOptions, { type: 'postgres' }>;

/**
 * Single source of truth for the connection options, so they can never drift apart: the TypeORM
 * CLI (`data-source.ts`), the operator commands (`openCliDataSource`) and the seed use them as is;
 * the Nest app (`DatabaseModule`) through `buildServerDataSourceOptions`, which only adds its
 * session timeouts.
 */
export function buildDataSourceOptions(
  environment: DatabaseEnvironment,
): PostgresDataSourceOptions {
  return {
    type: 'postgres',
    host: environment.DATABASE_HOST,
    port: environment.DATABASE_PORT,
    username: environment.DATABASE_USER,
    password: environment.DATABASE_PASSWORD,
    database: environment.DATABASE_NAME,
    // Without it, pg-pool waits forever for a connection (unreachable host, exhausted pool).
    connectTimeoutMS: 5_000,
    // The schema only ever changes through migrations, in every environment.
    synchronize: false,
    migrationsRun: false,
    // Both the app and the CLI run compiled code from `dist`.
    migrations: [join(__dirname, 'migrations', '*.js')],
    // GDPR: TypeORM logs would print SQL queries with their parameters (potential health data).
    logging: false,
  };
}
