// First: the environment of `AppModule` (see the file).
import {
  TEST_DATABASE,
  resetDatabaseBeforeBoot,
  restoreEnvironment,
} from './support/app-environment';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource, QueryFailedError, type EntityManager } from 'typeorm';
import { AppModule } from '../../src/app.module';
import type * as CliRuntime from '../../src/cli/cli-runtime';
import { clientErrorStatus } from '../../src/common/filters/raw-middleware-errors';
import { buildDataSourceOptions } from '../../src/database/database.options';
import { selectRows } from './support/sql';
import { ENTITIES } from './support/test-database';

// PostgreSQL session timeouts of the HTTP server only (ARCHITECTURE §11): 15 s per statement and
// 30 s idle in a transaction on the connections of `AppModule`; none on those of the CLIs and the
// migrations, which share the same database role.

const QUERY_CANCELED = '57014';

interface SessionTimeouts {
  readonly statement: string;
  readonly idleInTransaction: string;
}

async function sessionTimeoutsOf(source: DataSource | EntityManager): Promise<SessionTimeouts> {
  const [row] = await selectRows<{ statement: string; idle: string }>(
    source,
    "SELECT current_setting('statement_timeout') AS statement, current_setting('idle_in_transaction_session_timeout') AS idle",
  );
  if (row === undefined) {
    throw new Error('No settings row');
  }
  return { statement: row.statement, idleInTransaction: row.idle };
}

describe('PostgreSQL session timeouts', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    await resetDatabaseBeforeBoot();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
    restoreEnvironment();
  });

  it('limits the connections of the HTTP server: 15 s per statement, 30 s idle in transaction', async () => {
    await expect(sessionTimeoutsOf(dataSource)).resolves.toEqual({
      statement: '15s',
      idleInTransaction: '30s',
    });
  });

  it('keeps the limits on every pooled connection, inside a transaction too', async () => {
    // Concurrent transactions: each one holds its own connection of the pool.
    const seen = await Promise.all(
      Array.from({ length: 4 }, () =>
        dataSource.transaction((manager) => sessionTimeoutsOf(manager)),
      ),
    );

    expect(seen).toEqual(
      Array.from({ length: 4 }, () => ({ statement: '15s', idleInTransaction: '30s' })),
    );
  });

  it('cancels a statement past its limit with query_canceled, an unexpected error (generic 500)', async () => {
    // A lower limit for the time of one transaction, to prove the mechanism quickly.
    const error: unknown = await dataSource
      .transaction(async (manager) => {
        await manager.query("SET LOCAL statement_timeout = '100ms'");
        await manager.query('SELECT pg_sleep(2)');
      })
      .then(
        () => null,
        (failure: unknown) => failure,
      );

    expect(error).toBeInstanceOf(QueryFailedError);
    expect((error as QueryFailedError).driverError).toMatchObject({ code: QUERY_CANCELED });
    // Not taken for a client error by `LogSafeExceptionFilter`: it falls to the generic 500.
    expect(clientErrorStatus(error)).toBeNull();
  });

  it('ends a transaction left idle past its limit, and the pool recovers', async () => {
    // A lower limit for the time of one transaction: the server then closes the session.
    const outcome = dataSource.transaction(async (manager) => {
      await manager.query("SET LOCAL idle_in_transaction_session_timeout = '100ms'");
      await new Promise((resolve) => setTimeout(resolve, 300));
      await manager.query('SELECT 1');
    });

    await expect(outcome).rejects.toThrow();
    // The closed connection left the pool: every read gets a live one, with the server limits.
    const reads = await Promise.all(
      Array.from({ length: 10 }, () => sessionTimeoutsOf(dataSource)),
    );
    expect(reads).toEqual(
      Array.from({ length: 10 }, () => ({ statement: '15s', idleInTransaction: '30s' })),
    );
  });

  it('leaves the shared options of the migrations and the seed (buildDataSourceOptions) without any timeout', async () => {
    const shared = await new DataSource({
      ...buildDataSourceOptions(TEST_DATABASE),
      entities: ENTITIES,
    }).initialize();
    try {
      await expect(sessionTimeoutsOf(shared)).resolves.toEqual({
        statement: '0',
        idleInTransaction: '0',
      });
    } finally {
      await shared.destroy();
    }
  });

  it('leaves the operator commands (openCliDataSource, compiled) without any timeout', async () => {
    // `pnpm test:db` builds first: the compiled runtime reads `dist`, as in production.
    const runtime: unknown = await import(
      join(__dirname, '..', '..', 'dist', 'cli', 'cli-runtime.js')
    );
    const { openCliDataSource } = runtime as typeof CliRuntime;

    const cli = await openCliDataSource(TEST_DATABASE);
    try {
      await expect(sessionTimeoutsOf(cli)).resolves.toEqual({
        statement: '0',
        idleInTransaction: '0',
      });
    } finally {
      await cli.destroy();
    }
  });
});
