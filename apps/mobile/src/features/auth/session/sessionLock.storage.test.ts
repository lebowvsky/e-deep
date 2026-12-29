// An expired session on the real purge, database and secure store modules, over native ones faked in
// memory: whatever step the device storage stops at, the next launch must not have lost the data.
import { closeDiverDatabase } from '@/shared/lib/db/database';
import { purgeLocalData } from '@/shared/lib/db/purge';
import type { SqlConnection } from '@/shared/lib/db/connection';
import { openNodeConnection } from '@/shared/lib/localStore/testing/nodeConnection';

import {
  API_BASE_URL,
  DIVER_ID,
  EMAIL,
  fakeFetch,
  jsonResponse,
  loginResponse,
  PASSWORD,
  restoreApiBaseUrl,
  setApiBaseUrl,
} from '../testing/sessionFixtures';
import { lockSession } from './sessionLock';
import { restoreSession, signInDiver } from './sessionService';

jest.mock('@/shared/lib/mapCache');
jest.mock('@/shared/config/variant', () => ({ appVariant: () => 'production' }));
jest.mock('../../../../modules/device-privacy');

const mockEntries = new Map<string, string>();
/** The SecureStore writes left before every one fails, like a device going down. */
let mockWritesLeft = Number.POSITIVE_INFINITY;
const mockWrite = (change: () => void): Promise<void> => {
  if (mockWritesLeft <= 0) return Promise.reject(new Error('keychain'));
  mockWritesLeft -= 1;
  change();
  return Promise.resolve();
};
jest.mock('expo-secure-store', () => ({
  getItemAsync: (key: string) => Promise.resolve(mockEntries.get(key) ?? null),
  setItemAsync: (key: string, value: string) => mockWrite(() => mockEntries.set(key, value)),
  deleteItemAsync: (key: string) => mockWrite(() => mockEntries.delete(key)),
}));
jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) => Uint8Array.from({ length: count }, () => 7),
}));

const mockFiles = new Map<string, SqlConnection>();
const mockOpen = (name: string) => {
  const file = mockFiles.get(name) ?? openNodeConnection();
  mockFiles.set(name, file);
  return {
    execAsync: (sql: string) =>
      sql.startsWith('PRAGMA key') ? Promise.resolve() : file.execAsync(sql),
    runAsync: (sql: string, params: []) => file.runAsync(sql, params),
    getFirstAsync: (sql: string, params: [] = []) =>
      sql === 'PRAGMA cipher_version'
        ? Promise.resolve({ cipher_version: '4' })
        : file.getFirstAsync(sql, params),
    getAllAsync: (sql: string, params: []) => file.getAllAsync(sql, params),
    closeAsync: () => Promise.resolve(),
  };
};
jest.mock('expo-sqlite', () => ({
  defaultDatabaseDirectory: '/sandbox/SQLite',
  openDatabaseAsync: (name: string) => Promise.resolve(mockOpen(name)),
  deleteDatabaseAsync: (name: string) =>
    mockFiles.delete(name)
      ? Promise.resolve()
      : Promise.reject(new Error(`Database ${name} not found`)),
}));
jest.mock('expo-file-system', () => ({
  Directory: jest.fn(() => ({
    exists: true,
    list: () => [...mockFiles.keys()].map((name) => ({ name })),
  })),
}));

const FILE = `diver-${DIVER_ID}.db`;
const neverAsked = () => Promise.reject(new Error('unexpected diver change'));
const signIn = () => signInDiver(EMAIL, PASSWORD, neverAsked);

/** The app stops, then starts again with a storage that works. */
async function relaunch() {
  mockWritesLeft = 0;
  await closeDiverDatabase();
  mockWritesLeft = Number.POSITIVE_INFINITY;
  return restoreSession(jest.fn());
}

let fetchSpy: jest.SpiedFunction<typeof fetch>;

beforeEach(async () => {
  mockWritesLeft = Number.POSITIVE_INFINITY;
  await closeDiverDatabase();
  mockEntries.clear();
  mockFiles.clear();
  setApiBaseUrl(API_BASE_URL);
  fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(
    fakeFetch({
      'POST mobile/auth/login': () => Promise.resolve(jsonResponse(200, loginResponse())),
      'POST mobile/auth/logout': () => Promise.resolve(jsonResponse(204)),
    }),
  );
  const opened = await signIn();
  await opened?.connection.runAsync(
    'INSERT INTO outbox (id_key, change, sent, delete_after_creation) VALUES (?, ?, 0, 0)',
    ['dive', '{}'],
  );
});

afterEach(() => {
  fetchSpy.mockRestore();
  restoreApiBaseUrl();
});

it('keeps the changes of an expired session, and gives them back to its diver', async () => {
  await expect(lockSession()).resolves.toEqual({ unsyncedCount: 1 });
  await expect(relaunch()).resolves.toEqual({ status: 'signed-out', lock: { unsyncedCount: 1 } });

  await expect(signIn()).resolves.not.toBeNull();

  await expect(lockSession()).resolves.toEqual({ unsyncedCount: 1 });
});

it.each([0, 1, 2])('loses nothing when a lock stops after %i storage writes', async (writes) => {
  mockWritesLeft = writes;
  await lockSession();

  const restored = await relaunch();

  // Signed in again without a lock: the API answers the same 401.
  expect(['signed-in', 'signed-out']).toContain(restored.status);
  if (restored.status === 'signed-out') expect(restored.lock).toEqual({ unsyncedCount: 1 });
  await expect(lockSession()).resolves.toEqual({ unsyncedCount: 1 });
});

it.each([0, 1, 2, 3])(
  'loses nothing when the diver’s next sign-in stops after %i storage writes',
  async (writes) => {
    await lockSession();
    mockWritesLeft = writes;
    await signIn().catch(() => undefined);

    await relaunch();

    await expect(lockSession()).resolves.toEqual({ unsyncedCount: 1 });
  },
);

it.each([0, 1, 2, 3, 4, 5, 6])(
  'never claims an erase that stopped after %i storage writes, and finishes it',
  async (writes) => {
    await lockSession();
    mockWritesLeft = writes;
    const isErased = await purgeLocalData().then(
      () => true,
      () => false,
    );
    if (isErased) expect(mockFiles.has(FILE)).toBe(false);

    await relaunch();
    await purgeLocalData();

    expect(mockFiles.size).toBe(0);
    expect(mockEntries.size).toBe(0);
  },
);

it('closes the database when the device lost its secrets while the app runs', async () => {
  mockEntries.clear();

  await expect(lockSession()).resolves.toBeNull();
  await expect(signIn()).resolves.not.toBeNull();

  // A new key was written with the new database: the next launch reads it.
  expect(mockEntries.has('db.key')).toBe(true);
});
