// The device storage of the session, faked in memory over the mocked phase 5 modules. A test file
// mocks `@/shared/lib/secureStore/secureStore`, `@/shared/lib/db/database` and
// `@/shared/lib/db/purge` (see the session tests), then calls `installFakeDevice()`.
import type { SqlConnection } from '@/shared/lib/db/connection';
import { openDiverDatabase } from '@/shared/lib/db/database';
import { migrateDatabase } from '@/shared/lib/db/migrations';
import {
  closeLocalData,
  hasLeftoverData,
  purgeLocalData,
  switchDiver,
} from '@/shared/lib/db/purge';
import { endTransactions } from '@/shared/lib/db/transaction';
import { writeStoredProfile } from '@/shared/lib/localStore/storedProfile';
import { openNodeConnection } from '@/shared/lib/localStore/testing/nodeConnection';
import { queryClient } from '@/shared/lib/query/queryClient';
import {
  clearLock,
  clearToken,
  isLocked,
  readDatabaseKey,
  readDiverId,
  readToken,
  writeLock,
  writeToken,
} from '@/shared/lib/secureStore/secureStore';

export interface FakeDevice {
  token: string | null;
  diverId: string | null;
  /** Whether a database key is stored: set by the test (the faked `openDiverDatabase` writes none). */
  dbKey: boolean;
  /** Whether the session expired with its data kept. */
  isLocked: boolean;
}

/** A migrated database in memory, holding `profile` when given. */
export async function openFakeDatabase(profile?: object): Promise<SqlConnection> {
  const connection = openNodeConnection();
  await migrateDatabase(connection);
  if (profile !== undefined) await writeStoredProfile(connection, profile);
  return connection;
}

/** A new connection to the same data: the one before may have been closed. */
function connectTo(file: SqlConnection): SqlConnection {
  return {
    execAsync: (sql) => file.execAsync(sql),
    runAsync: (sql, params) => file.runAsync(sql, params),
    getFirstAsync: (sql, params) => file.getFirstAsync(sql, params),
    getAllAsync: (sql, params) => file.getAllAsync(sql, params),
  };
}

/**
 * Wires the mocks to one in-memory device, like the real modules (switchDiver purges another
 * diver; a purge ends the open database). `profile`: what the database already holds.
 */
export function installFakeDevice(initial: Partial<FakeDevice> = {}, profile?: object): FakeDevice {
  const device: FakeDevice = {
    token: null,
    diverId: null,
    dbKey: false,
    isLocked: false,
    ...initial,
  };
  // The file, then the connection open on it: closing one keeps the other.
  let file: Promise<SqlConnection> | null = null;
  let opened: Promise<SqlConnection> | null = null;
  let stored = profile;
  // The cache outlives a test of the file: this device starts without it.
  queryClient.clear();
  const close = async () => {
    const closing = opened;
    opened = null;
    queryClient.clear();
    if (closing !== null) await endTransactions(await closing);
  };
  const purge = () => {
    void close();
    file = null;
    device.isLocked = false;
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
  jest.mocked(clearToken).mockImplementation(() => {
    device.token = null;
    return Promise.resolve();
  });
  jest.mocked(isLocked).mockImplementation(() => Promise.resolve(device.isLocked));
  jest.mocked(writeLock).mockImplementation(() => {
    device.isLocked = true;
    return Promise.resolve();
  });
  jest.mocked(clearLock).mockImplementation(() => {
    device.isLocked = false;
    return Promise.resolve();
  });
  jest.mocked(closeLocalData).mockImplementation(close);
  // The faked database needs no key: always there for a stored diver.
  jest
    .mocked(readDatabaseKey)
    .mockImplementation(() => Promise.resolve(device.diverId === null ? null : '0f'.repeat(32)));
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
  jest.mocked(openDiverDatabase).mockImplementation(() => {
    file ??= openFakeDatabase(stored);
    return (opened ??= file.then(connectTo));
  });
  return device;
}
