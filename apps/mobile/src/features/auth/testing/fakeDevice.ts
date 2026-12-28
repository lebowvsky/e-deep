// The device storage of the session, faked in memory over the mocked phase 5 modules. A test file
// mocks `@/shared/lib/secureStore/secureStore`, `@/shared/lib/db/database` and
// `@/shared/lib/db/purge` (see the session tests), then calls `installFakeDevice()`.
import type { SqlConnection } from '@/shared/lib/db/connection';
import { openDiverDatabase } from '@/shared/lib/db/database';
import { migrateDatabase } from '@/shared/lib/db/migrations';
import { hasLeftoverData, purgeLocalData, switchDiver } from '@/shared/lib/db/purge';
import { endTransactions } from '@/shared/lib/db/transaction';
import { writeStoredProfile } from '@/shared/lib/localStore/storedProfile';
import { openNodeConnection } from '@/shared/lib/localStore/testing/nodeConnection';
import { queryClient } from '@/shared/lib/query/queryClient';
import { readDiverId, readToken, writeToken } from '@/shared/lib/secureStore/secureStore';

export interface FakeDevice {
  token: string | null;
  diverId: string | null;
  /** Whether a database key is stored: set by the test (the faked `openDiverDatabase` writes none). */
  dbKey: boolean;
}

/** A migrated database in memory, holding `profile` when given. */
export async function openFakeDatabase(profile?: object): Promise<SqlConnection> {
  const connection = openNodeConnection();
  await migrateDatabase(connection);
  if (profile !== undefined) await writeStoredProfile(connection, profile);
  return connection;
}

/**
 * Wires the mocks to one in-memory device, like the real modules (switchDiver purges another
 * diver; a purge ends the open database). `profile`: what the database already holds.
 */
export function installFakeDevice(initial: Partial<FakeDevice> = {}, profile?: object): FakeDevice {
  const device: FakeDevice = { token: null, diverId: null, dbKey: false, ...initial };
  let opened: Promise<SqlConnection> | null = null;
  let stored = profile;
  // The cache outlives a test of the file: this device starts without it.
  queryClient.clear();
  const purge = () => {
    queryClient.clear();
    void opened?.then(endTransactions);
    opened = null;
    stored = undefined;
    device.token = null;
    device.diverId = null;
    device.dbKey = false;
  };
  jest.mocked(readToken).mockImplementation(() => Promise.resolve(device.token));
  jest.mocked(writeToken).mockImplementation((token) => {
    device.token = token;
    return Promise.resolve();
  });
  jest.mocked(readDiverId).mockImplementation(() => Promise.resolve(device.diverId));
  jest
    .mocked(hasLeftoverData)
    .mockImplementation(() => Promise.resolve(device.diverId !== null || device.dbKey));
  jest.mocked(purgeLocalData).mockImplementation(() => {
    purge();
    return Promise.resolve();
  });
  jest.mocked(switchDiver).mockImplementation((diverId) => {
    const isOtherDiver = device.diverId !== null && device.diverId !== diverId;
    if (isOtherDiver || (device.diverId === null && device.dbKey)) purge();
    device.diverId = diverId;
    return Promise.resolve();
  });
  jest.mocked(openDiverDatabase).mockReset();
  jest.mocked(openDiverDatabase).mockImplementation(() => (opened ??= openFakeDatabase(stored)));
  return device;
}
