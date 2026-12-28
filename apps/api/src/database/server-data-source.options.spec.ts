import type { DatabaseEnvironment } from '../config/environment';
import { buildDataSourceOptions } from './database.options';
import {
  buildServerDataSourceOptions,
  withServerSessionTimeouts,
} from './server-data-source.options';

const ENVIRONMENT: DatabaseEnvironment = {
  DATABASE_HOST: 'localhost',
  DATABASE_PORT: 5432,
  DATABASE_USER: 'edeep',
  DATABASE_PASSWORD: 'secret',
  DATABASE_NAME: 'edeep',
};

describe('buildServerDataSourceOptions', () => {
  it('sets the session timeouts of the HTTP server: 15 s per statement, 30 s idle in transaction', () => {
    expect(buildServerDataSourceOptions(ENVIRONMENT)).toMatchObject({
      extra: { statement_timeout: 15_000, idle_in_transaction_session_timeout: 30_000 },
      autoLoadEntities: true,
    });
  });

  it('keeps every shared option, the connection timeout included', () => {
    expect(buildServerDataSourceOptions(ENVIRONMENT)).toMatchObject({
      ...buildDataSourceOptions(ENVIRONMENT),
      connectTimeoutMS: 5_000,
    });
  });

  it('leaves the options of the CLIs and migrations without any timeout', () => {
    const extra: unknown = buildDataSourceOptions(ENVIRONMENT).extra;

    expect(extra ?? {}).not.toHaveProperty('statement_timeout');
    expect(extra ?? {}).not.toHaveProperty('idle_in_transaction_session_timeout');
  });
});

describe('withServerSessionTimeouts', () => {
  it('keeps the keys the shared options put in the client config', () => {
    const shared = { ...buildDataSourceOptions(ENVIRONMENT), extra: { max: 20 } };

    expect(withServerSessionTimeouts(shared).extra).toEqual({
      max: 20,
      statement_timeout: 15_000,
      idle_in_transaction_session_timeout: 30_000,
    });
  });
});
