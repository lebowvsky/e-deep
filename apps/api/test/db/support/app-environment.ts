import { randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../../../src/database/database.options';
import { ENTITIES, resetDatabase, testDatabaseEnvironment } from './test-database';

// Imported FIRST by a db test that boots the whole `AppModule`: `ConfigModule.forRoot` reads and
// validates the environment as soon as `app.module.ts` is imported, and the runtime environment
// wins over `.env`. Points it at the `_test` database, with the sign-up open, local http cookies
// and a TOTP key drawn for the test file (staff accounts are enrolled with it). Jest gives each test file its own copy of `process.env`; `restoreEnvironment`
// puts the previous values back anyway.

// Read before the overrides: `testDatabaseEnvironment()` derives the `_test` name from the
// environment, which then already holds it: a suite that boots `AppModule` uses this one.
export const TEST_DATABASE = testDatabaseEnvironment();

const OVERRIDES = {
  NODE_ENV: 'test',
  DATABASE_NAME: TEST_DATABASE.DATABASE_NAME,
  REGISTRATION_ENABLED: 'true',
  SESSION_COOKIE_SECURE: 'false',
  ALLOWED_ORIGINS: 'http://localhost:5173',
  TOTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  INVITE_TOKEN_KEY: randomBytes(32).toString('base64'),
  WEB_PUBLIC_URL: 'http://localhost:5173',
} as const;

const previous = Object.fromEntries(Object.keys(OVERRIDES).map((key) => [key, process.env[key]]));

Object.assign(process.env, OVERRIDES);

export function restoreEnvironment(): void {
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

/**
 * Empties the test database through a short-lived connection: to call BEFORE `app.init()`. The
 * boot runs `TotpKeyBootCheck` (D42), which refuses any staff secret its `TOTP_ENCRYPTION_KEY`
 * cannot decrypt, and every test file draws its own key (above): a staff account left by the
 * previous suite (admin-login, account-provisioning, totp-key-boot-check…) would fail the boot.
 */
export async function resetDatabaseBeforeBoot(): Promise<void> {
  const dataSource = await new DataSource({
    ...buildDataSourceOptions(TEST_DATABASE),
    entities: ENTITIES,
  }).initialize();
  try {
    await resetDatabase(dataSource);
  } finally {
    await dataSource.destroy();
  }
}
