import { join } from 'node:path';
import { DataSource } from 'typeorm';
import type { DatabaseEnvironment } from '../../../src/config/environment';
import { buildDataSourceOptions } from '../../../src/database/database.options';
import { loadDatabaseEnvironment } from '../../../src/database/load-database-environment';
import { Account } from '../../../src/modules/accounts/account.entity';
import { AuthEvent } from '../../../src/modules/auth/auth-event.entity';
import { Session } from '../../../src/modules/auth/session.entity';
import { Buddy } from '../../../src/modules/buddies/buddy.entity';
import { CertificationLevel } from '../../../src/modules/certification-levels/certification-level.entity';
import { DiverBlock } from '../../../src/modules/connections/diver-block.entity';
import { DiverConnection } from '../../../src/modules/connections/diver-connection.entity';
import { DiverInviteCode } from '../../../src/modules/connections/diver-invite-code.entity';
import { Consent } from '../../../src/modules/consents/consent.entity';
import { DiveShare } from '../../../src/modules/dive-shares/dive-share.entity';
import { DiveSite } from '../../../src/modules/dive-sites/dive-site.entity';
import { Diver } from '../../../src/modules/divers/diver.entity';
import { DiveBuddy } from '../../../src/modules/dives/dive-buddy.entity';
import { DiveEvent } from '../../../src/modules/dives/dive-event.entity';
import { DiveObservation } from '../../../src/modules/dives/dive-observation.entity';
import { DiveParticipation } from '../../../src/modules/dives/dive-participation.entity';

const API_ROOT = join(__dirname, '..', '..', '..');

/** Compiled migrations (`pnpm test:db` builds first): the same files `migration:run` plays (D7). */
export const COMPILED_MIGRATIONS = join(API_ROOT, 'dist', 'database', 'migrations', '*.js');

export const ENTITIES = [
  CertificationLevel,
  Diver,
  DiveSite,
  Buddy,
  DiveEvent,
  DiveParticipation,
  DiveBuddy,
  DiveObservation,
  Account,
  Session,
  Consent,
  AuthEvent,
  DiverInviteCode,
  DiverConnection,
  DiverBlock,
  DiveShare,
];

/** The dev database from `apps/api/.env` (the docker compose one). */
export function loadDevDatabaseEnvironment(): DatabaseEnvironment {
  return loadDatabaseEnvironment();
}

/** Dedicated test database, next to the dev one: `<DATABASE_NAME>_test`, dropped and recreated. */
export function testDatabaseEnvironment(): DatabaseEnvironment {
  const environment = loadDevDatabaseEnvironment();
  const name = `${environment.DATABASE_NAME}_test`;
  if (!/^[a-z0-9_]+$/.test(name)) {
    throw new Error('Unsupported test database name');
  }
  return { ...environment, DATABASE_NAME: name };
}

export function createTestDataSource(): DataSource {
  return new DataSource({
    ...buildDataSourceOptions(testDatabaseEnvironment()),
    entities: ENTITIES,
    migrations: [COMPILED_MIGRATIONS],
  });
}

const SEEDED_LEVELS = "agency = 'FFESSM' AND code IN ('N1', 'N2', 'N3', 'N4')";

/** Empties every table and restores the seeded reference data. */
export async function resetDatabase(dataSource: DataSource): Promise<void> {
  await dataSource.query(
    'TRUNCATE auth_events, sessions, accounts, consents, dive_shares, diver_blocks, diver_connections, diver_invite_codes, dive_observations, dive_buddies, dive_participations, dive_events, buddies, dive_sites, divers',
  );
  await dataSource.query(`DELETE FROM certification_levels WHERE NOT (${SEEDED_LEVELS})`);
  await dataSource.query('UPDATE certification_levels SET is_active = true WHERE NOT is_active');
}
