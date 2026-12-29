import * as SQLite from 'expo-sqlite';

import { InvalidDiverIdError } from '@/shared/lib/diverId';
import { clearMapCache } from '@/shared/lib/mapCache';
import { LOCAL_DATA, queryClient } from '@/shared/lib/query/queryClient';
import {
  clearLock,
  clearSecureStore,
  clearToken,
  MalformedSecureValueError,
  readDatabaseKey,
  readDiverId,
  SecureStoreError,
  writeDiverId,
} from '@/shared/lib/secureStore/secureStore';

import {
  closeDiverDatabase,
  openDiverId,
  storedDatabaseDivers,
  withOpeningsRefused,
} from './database';
import {
  closeLocalData,
  DatabasePurgeError,
  hasLeftoverData,
  purgeLocalData,
  switchDiver,
} from './purge';

jest.mock('@/shared/lib/mapCache');
jest.mock('@/shared/lib/secureStore/secureStore', () => {
  const actual: typeof import('@/shared/lib/secureStore/secureStore') = jest.requireActual(
    '@/shared/lib/secureStore/secureStore',
  );
  return {
    MalformedSecureValueError: actual.MalformedSecureValueError,
    SecureStoreError: actual.SecureStoreError,
    readDiverId: jest.fn(),
    clearLock: jest.fn(() => Promise.resolve()),
    readDatabaseKey: jest.fn(),
    writeDiverId: jest.fn(() => Promise.resolve()),
    clearToken: jest.fn(() => Promise.resolve()),
    clearSecureStore: jest.fn(() => Promise.resolve()),
  };
});
jest.mock('./database', () => ({
  databaseFileName: (diverId: string) => `diver-${diverId}.db`,
  openDiverId: jest.fn(() => null),
  storedDatabaseDivers: jest.fn(() => []),
  closeDiverDatabase: jest.fn(() => Promise.resolve()),
  withOpeningsRefused: jest.fn((purge: () => Promise<void>) => purge()),
}));
jest.mock('expo-sqlite', () => ({
  deleteDatabaseAsync: jest.fn(() => Promise.resolve()),
}));

const DIVER_ID = '0193f3a8-7c2e-7a41-9b2d-5e8f1c3a6d40';
const OTHER_DIVER_ID = '0193f3a8-7c2e-7a41-9b2d-5e8f1c3a6d41';
const KEY = '0f'.repeat(32);

// The first call's rank among every mock call of the test.
const callOrder = (fn: (...args: never[]) => unknown) =>
  jest.mocked(fn).mock.invocationCallOrder[0] ?? Number.NaN;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(readDiverId).mockResolvedValue(DIVER_ID);
  jest.mocked(readDatabaseKey).mockResolvedValue(KEY);
  jest.mocked(openDiverId).mockReturnValue(null);
  jest.mocked(storedDatabaseDivers).mockReturnValue([]);
});

describe('closeLocalData', () => {
  it('closes the database and empties the cache, deleting nothing', async () => {
    queryClient.setQueryData([LOCAL_DATA, 'logbook'], ['a dive']);

    await closeLocalData();

    expect(closeDiverDatabase).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData([LOCAL_DATA, 'logbook'])).toBeUndefined();
    expect(SQLite.deleteDatabaseAsync).not.toHaveBeenCalled();
    expect(clearSecureStore).not.toHaveBeenCalled();
  });
});

describe('purgeLocalData', () => {
  it('removes the lock of an expired session with the token', async () => {
    await purgeLocalData();

    expect(callOrder(clearLock)).toBeLessThan(callOrder(clearToken));
  });

  it('empties the map cache once the health data is gone, and keeps the secrets when it cannot', async () => {
    await purgeLocalData();
    expect(callOrder(SQLite.deleteDatabaseAsync)).toBeLessThan(callOrder(clearMapCache));
    expect(callOrder(clearMapCache)).toBeLessThan(callOrder(clearSecureStore));

    jest.clearAllMocks();
    jest.mocked(clearMapCache).mockRejectedValueOnce(new Error('map cache'));
    await expect(purgeLocalData()).rejects.toThrow('map cache');
    expect(SQLite.deleteDatabaseAsync).toHaveBeenCalled();
    // The next purge finds them, and tries again.
    expect(clearSecureStore).not.toHaveBeenCalled();
  });

  it('deletes the files no stored id points to', async () => {
    jest.mocked(readDiverId).mockResolvedValue(null);
    jest.mocked(storedDatabaseDivers).mockReturnValue([OTHER_DIVER_ID]);

    await purgeLocalData();

    expect(SQLite.deleteDatabaseAsync).toHaveBeenCalledWith(`diver-${OTHER_DIVER_ID}.db`);
    expect(callOrder(SQLite.deleteDatabaseAsync)).toBeLessThan(callOrder(clearSecureStore));
  });

  it('fails without quoting the file system when the files cannot be listed', async () => {
    jest.mocked(storedDatabaseDivers).mockImplementation(() => {
      throw new Error(`cannot read diver-${DIVER_ID}.db`);
    });

    const error: unknown = await purgeLocalData().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(DatabasePurgeError);
    expect(error).not.toHaveProperty('message', expect.stringContaining(DIVER_ID));
    expect(clearSecureStore).not.toHaveBeenCalled();
  });

  it('deletes the token, closes and deletes the database, then clears the secrets', async () => {
    await purgeLocalData();

    expect(SQLite.deleteDatabaseAsync).toHaveBeenCalledWith(`diver-${DIVER_ID}.db`);
    expect(callOrder(clearToken)).toBeLessThan(callOrder(closeDiverDatabase));
    expect(callOrder(closeDiverDatabase)).toBeLessThan(callOrder(SQLite.deleteDatabaseAsync));
    expect(callOrder(SQLite.deleteDatabaseAsync)).toBeLessThan(callOrder(clearSecureStore));
  });

  it('empties the query cache once the database is closed, even when its file stays', async () => {
    queryClient.setQueryData([LOCAL_DATA, 'logbook'], ['a dive']);
    const clear = jest.spyOn(queryClient, 'clear');
    jest.mocked(SQLite.deleteDatabaseAsync).mockRejectedValueOnce(new Error('disk I/O error'));

    await expect(purgeLocalData()).rejects.toThrow(DatabasePurgeError);

    expect(queryClient.getQueryData([LOCAL_DATA, 'logbook'])).toBeUndefined();
    expect(callOrder(closeDiverDatabase)).toBeLessThan(clear.mock.invocationCallOrder[0] ?? 0);
  });

  it('closes the database and empties the cache even when the stored diver cannot be read', async () => {
    queryClient.setQueryData([LOCAL_DATA, 'logbook'], ['a dive']);
    const failure = new SecureStoreError('read', 'diverId');
    jest.mocked(readDiverId).mockRejectedValueOnce(failure);

    await expect(purgeLocalData()).rejects.toBe(failure);

    expect(closeDiverDatabase).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData([LOCAL_DATA, 'logbook'])).toBeUndefined();
  });

  it('empties the cache even when the database does not close', async () => {
    queryClient.setQueryData([LOCAL_DATA, 'logbook'], ['a dive']);
    const failure = new Error('database is busy');
    jest.mocked(closeDiverDatabase).mockRejectedValueOnce(failure);

    await expect(purgeLocalData()).rejects.toBe(failure);

    expect(queryClient.getQueryData([LOCAL_DATA, 'logbook'])).toBeUndefined();
    expect(SQLite.deleteDatabaseAsync).not.toHaveBeenCalled();
  });

  it('refuses the openings of the database from the start', async () => {
    await purgeLocalData();

    expect(withOpeningsRefused).toHaveBeenCalledTimes(1);
    expect(callOrder(withOpeningsRefused)).toBeLessThan(callOrder(clearToken));
  });

  it('deletes the open database too when it is not the stored diver’s', async () => {
    jest.mocked(openDiverId).mockReturnValue(OTHER_DIVER_ID);

    await purgeLocalData();

    expect(jest.mocked(SQLite.deleteDatabaseAsync).mock.calls).toEqual([
      [`diver-${OTHER_DIVER_ID}.db`],
      [`diver-${DIVER_ID}.db`],
    ]);
  });

  it.each([
    [
      'iOS',
      `Calling the 'deleteDatabaseAsync' function has failed\n→ Caused by: Database /x/diver-${DIVER_ID}.db not found`,
    ],
    ['Android', `Database 'diver-${DIVER_ID}.db' not found`],
  ])('tolerates a missing database file (%s message)', async (_platform, message) => {
    jest.mocked(SQLite.deleteDatabaseAsync).mockRejectedValueOnce(new Error(message));

    await expect(purgeLocalData()).resolves.toBeUndefined();
    expect(clearSecureStore).toHaveBeenCalled();
  });

  it('stops before the diver id and the key when the file cannot be deleted, without naming it', async () => {
    jest
      .mocked(SQLite.deleteDatabaseAsync)
      .mockRejectedValueOnce(
        new Error(`Unable to delete the database file for diver-${DIVER_ID}.db`),
      );

    const error: unknown = await purgeLocalData().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(DatabasePurgeError);
    expect(error).not.toHaveProperty('message', expect.stringContaining(DIVER_ID));
    // The token is gone (no silent sign-in at the next launch); the id and the key stay, so the
    // next purge finds the database again.
    expect(clearToken).toHaveBeenCalledTimes(1);
    expect(clearSecureStore).not.toHaveBeenCalled();
  });

  it('runs one purge for callers that arrive while it runs', async () => {
    let finishClose: () => void = () => undefined;
    jest.mocked(closeDiverDatabase).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishClose = resolve;
      }),
    );

    const first = purgeLocalData();
    const second = purgeLocalData();
    await Promise.resolve();
    const third = purgeLocalData();
    finishClose();
    await Promise.all([first, second, third]);

    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(clearToken).toHaveBeenCalledTimes(1);
    expect(clearSecureStore).toHaveBeenCalledTimes(1);
  });

  it('starts a new purge once the previous one is over, even a failed one', async () => {
    jest.mocked(SQLite.deleteDatabaseAsync).mockRejectedValueOnce(new Error('disk I/O error'));

    await expect(purgeLocalData()).rejects.toBeInstanceOf(DatabasePurgeError);
    await purgeLocalData();

    expect(clearToken).toHaveBeenCalledTimes(2);
    expect(clearSecureStore).toHaveBeenCalledTimes(1);
  });

  it('still clears the secrets when no diver is stored, or a malformed one', async () => {
    jest.mocked(readDiverId).mockResolvedValueOnce(null);
    await purgeLocalData();
    jest.mocked(readDiverId).mockRejectedValueOnce(new MalformedSecureValueError('diverId'));
    await purgeLocalData();

    expect(SQLite.deleteDatabaseAsync).not.toHaveBeenCalled();
    expect(clearSecureStore).toHaveBeenCalledTimes(2);
  });
});

describe('switchDiver', () => {
  it('deletes another diver’s orphan file, and keeps the one signing in', async () => {
    jest.mocked(storedDatabaseDivers).mockReturnValue([DIVER_ID, OTHER_DIVER_ID]);

    await switchDiver(DIVER_ID);

    expect(jest.mocked(SQLite.deleteDatabaseAsync).mock.calls).toEqual([
      [`diver-${OTHER_DIVER_ID}.db`],
    ]);
  });

  it('signs in all the same when an orphan file cannot be deleted', async () => {
    jest.mocked(storedDatabaseDivers).mockReturnValue([OTHER_DIVER_ID]);
    jest.mocked(SQLite.deleteDatabaseAsync).mockRejectedValueOnce(new Error('disk I/O error'));

    await switchDiver(DIVER_ID);

    expect(writeDiverId).toHaveBeenCalledWith(DIVER_ID);
  });

  it('purges everything of the previous diver, then stores the new one', async () => {
    await switchDiver(OTHER_DIVER_ID);

    expect(SQLite.deleteDatabaseAsync).toHaveBeenCalledWith(`diver-${DIVER_ID}.db`);
    expect(clearSecureStore).toHaveBeenCalled();
    expect(callOrder(clearSecureStore)).toBeLessThan(callOrder(writeDiverId));
    expect(writeDiverId).toHaveBeenCalledWith(OTHER_DIVER_ID);
  });

  it('keeps the data when the same diver signs in again', async () => {
    await switchDiver(DIVER_ID);

    expect(clearSecureStore).not.toHaveBeenCalled();
    expect(writeDiverId).toHaveBeenCalledWith(DIVER_ID);
  });

  it('purges nothing on a first sign-in', async () => {
    jest.mocked(readDiverId).mockResolvedValue(null);
    jest.mocked(readDatabaseKey).mockResolvedValue(null);

    await switchDiver(DIVER_ID);

    expect(clearSecureStore).not.toHaveBeenCalled();
    expect(writeDiverId).toHaveBeenCalledWith(DIVER_ID);
  });

  it.each([
    ['a database key', () => Promise.resolve(KEY)],
    [
      'a malformed database key',
      () => Promise.reject(new MalformedSecureValueError('databaseKey')),
    ],
  ])('purges %s stored without a diver id before storing the new one', async (_case, key) => {
    jest.mocked(readDiverId).mockResolvedValue(null);
    jest.mocked(readDatabaseKey).mockImplementation(key);

    await switchDiver(DIVER_ID);

    expect(clearSecureStore).toHaveBeenCalledTimes(1);
    expect(callOrder(clearSecureStore)).toBeLessThan(callOrder(writeDiverId));
    expect(writeDiverId).toHaveBeenCalledWith(DIVER_ID);
  });

  it('purges when the stored diver id is malformed', async () => {
    jest.mocked(readDiverId).mockRejectedValue(new MalformedSecureValueError('diverId'));

    await switchDiver(DIVER_ID);

    expect(clearSecureStore).toHaveBeenCalled();
  });

  it('purges when another diver’s database is open', async () => {
    jest.mocked(readDiverId).mockResolvedValue(null);
    jest.mocked(openDiverId).mockReturnValue(OTHER_DIVER_ID);

    await switchDiver(DIVER_ID);

    expect(SQLite.deleteDatabaseAsync).toHaveBeenCalledWith(`diver-${OTHER_DIVER_ID}.db`);
  });

  it('refuses an invalid diver id before anything else', async () => {
    await expect(switchDiver('Diver@Example.com')).rejects.toThrow(InvalidDiverIdError);
    expect(readDiverId).not.toHaveBeenCalled();
    expect(writeDiverId).not.toHaveBeenCalled();
  });
});

describe('hasLeftoverData', () => {
  it.each([
    ['a diver id and a key', DIVER_ID, KEY, true],
    ['a diver id alone', DIVER_ID, null, true],
    ['a key alone', null, KEY, true],
    ['nothing', null, null, false],
  ])('reports %s', async (_case, diverId, key, expected) => {
    jest.mocked(readDiverId).mockResolvedValue(diverId);
    jest.mocked(readDatabaseKey).mockResolvedValue(key);

    await expect(hasLeftoverData()).resolves.toBe(expected);
  });

  it('counts malformed values', async () => {
    jest.mocked(readDiverId).mockRejectedValueOnce(new MalformedSecureValueError('diverId'));
    await expect(hasLeftoverData()).resolves.toBe(true);

    jest.mocked(readDiverId).mockResolvedValue(null);
    jest
      .mocked(readDatabaseKey)
      .mockRejectedValueOnce(new MalformedSecureValueError('databaseKey'));
    await expect(hasLeftoverData()).resolves.toBe(true);
  });

  it('passes on a SecureStore failure', async () => {
    jest.mocked(readDiverId).mockRejectedValue(new SecureStoreError('read', 'diverId'));

    await expect(hasLeftoverData()).rejects.toBeInstanceOf(SecureStoreError);
  });
});
