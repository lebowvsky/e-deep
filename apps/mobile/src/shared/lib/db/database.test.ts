import * as SQLite from 'expo-sqlite';

import { InvalidDiverIdError } from '@/shared/lib/diverId';
import { readOrCreateDatabaseKey } from '@/shared/lib/secureStore/secureStore';

import { excludeFromBackup } from '../../../../modules/device-privacy';
import {
  closeDiverDatabase,
  DatabaseKeyMismatchError,
  DatabaseNotEncryptedError,
  databaseBackupStatus,
  openDiverDatabase,
  openDiverId,
} from './database';

jest.mock('../../../../modules/device-privacy');
jest.mock('@/shared/lib/secureStore/secureStore', () => ({
  readOrCreateDatabaseKey: jest.fn(),
}));
jest.mock('expo-sqlite', () => ({
  defaultDatabaseDirectory: '/sandbox/Documents/SQLite',
  openDatabaseAsync: jest.fn(),
}));

const DIVER_ID = '0193f3a8-7c2e-7a41-9b2d-5e8f1c3a6d40';
const OTHER_DIVER_ID = '0193f3a8-7c2e-7a41-9b2d-5e8f1c3a6d41';
const KEY = '0f'.repeat(32);

// `cipherRow`: the row of `PRAGMA cipher_version`; SQLite without SQLCipher returns none.
// `masterRead`: the first read of the file, which fails with a wrong key.
function fakeDatabase(
  cipherRow: unknown = { cipher_version: '4.6.1 community' },
  masterRead: () => Promise<unknown> = () => Promise.resolve({ 'count(*)': 0 }),
) {
  return {
    execAsync: jest.fn<Promise<void>, [string]>(() => Promise.resolve()),
    getFirstAsync: jest.fn<Promise<unknown>, [string]>((sql) =>
      sql === 'PRAGMA cipher_version' ? Promise.resolve(cipherRow) : masterRead(),
    ),
    closeAsync: jest.fn<Promise<void>, []>(() => Promise.resolve()),
  };
}

type FakeDatabase = ReturnType<typeof fakeDatabase>;

function willOpen(database: FakeDatabase) {
  // The fake implements only what the module calls.
  jest
    .mocked(SQLite.openDatabaseAsync)
    .mockResolvedValueOnce(database as unknown as SQLite.SQLiteDatabase);
}

beforeEach(async () => {
  await closeDiverDatabase();
  jest.clearAllMocks();
  jest.mocked(readOrCreateDatabaseKey).mockResolvedValue(KEY);
});

describe('openDiverDatabase', () => {
  it('opens diver-<id>.db with the raw key as the very first statement', async () => {
    const database = fakeDatabase();
    willOpen(database);

    await openDiverDatabase(DIVER_ID);

    expect(SQLite.openDatabaseAsync).toHaveBeenCalledWith(`diver-${DIVER_ID}.db`);
    expect(database.execAsync.mock.calls[0]).toEqual([`PRAGMA key = "x'${KEY}'";`]);
    expect(database.execAsync.mock.invocationCallOrder[0]).toBeLessThan(
      database.getFirstAsync.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('checks cipher_version, then sets WAL and foreign keys', async () => {
    const database = fakeDatabase();
    willOpen(database);

    await openDiverDatabase(DIVER_ID);

    expect(database.getFirstAsync.mock.calls.map(([sql]) => sql)).toEqual([
      'PRAGMA cipher_version',
      'SELECT count(*) FROM sqlite_master',
    ]);
    expect(database.execAsync.mock.calls.map(([sql]) => sql)).toEqual([
      `PRAGMA key = "x'${KEY}'";`,
      'PRAGMA journal_mode = WAL;',
      'PRAGMA foreign_keys = ON;',
    ]);
    expect(database.closeAsync).not.toHaveBeenCalled();
  });

  it('excludes the database directory from the backup before the file is opened', async () => {
    willOpen(fakeDatabase());

    await openDiverDatabase(DIVER_ID);

    expect(excludeFromBackup).toHaveBeenCalledWith('/sandbox/Documents/SQLite');
    expect(jest.mocked(excludeFromBackup).mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(SQLite.openDatabaseAsync).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it.each([null, { cipher_version: '' }, {}])(
    'closes the database and refuses it when PRAGMA cipher_version returns %p',
    async (cipherRow) => {
      const database = fakeDatabase(cipherRow);
      willOpen(database);

      await expect(openDiverDatabase(DIVER_ID)).rejects.toThrow(DatabaseNotEncryptedError);
      expect(database.closeAsync).toHaveBeenCalled();
      expect(database.execAsync).toHaveBeenCalledTimes(1);
      expect(openDiverId()).toBeNull();
    },
  );

  it('closes the database and reports a key that cannot read it, quoting neither', async () => {
    const database = fakeDatabase(undefined, () =>
      Promise.reject(new Error(`file is not a database: diver-${DIVER_ID}.db`)),
    );
    willOpen(database);

    const error: unknown = await openDiverDatabase(DIVER_ID).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(DatabaseKeyMismatchError);
    expect(error).not.toHaveProperty('message', expect.stringContaining(DIVER_ID));
    expect(error).not.toHaveProperty('message', expect.stringContaining(KEY));
    expect(database.closeAsync).toHaveBeenCalled();
    expect(database.execAsync).toHaveBeenCalledTimes(1);
    expect(openDiverId()).toBeNull();
  });

  it.each(['0193F3A8-7C2E-7A41-9B2D-5E8F1C3A6D40', '../secrets', 'diver@example.com'])(
    'refuses the diver id %p without touching SQLite',
    async (diverId) => {
      await expect(openDiverDatabase(diverId)).rejects.toThrow(InvalidDiverIdError);
      await expect(openDiverDatabase(diverId)).rejects.not.toThrow(diverId);
      expect(SQLite.openDatabaseAsync).not.toHaveBeenCalled();
    },
  );

  it('does not create the file when the key cannot be read', async () => {
    jest.mocked(readOrCreateDatabaseKey).mockRejectedValueOnce(new Error('keychain'));

    await expect(openDiverDatabase(DIVER_ID)).rejects.toThrow('keychain');
    expect(SQLite.openDatabaseAsync).not.toHaveBeenCalled();
  });

  it('shares one connection between concurrent opens of the same diver', async () => {
    willOpen(fakeDatabase());

    const [first, second] = await Promise.all([
      openDiverDatabase(DIVER_ID),
      openDiverDatabase(DIVER_ID),
    ]);

    expect(first).toBe(second);
    expect(SQLite.openDatabaseAsync).toHaveBeenCalledTimes(1);
  });

  it("closes another diver's database before opening", async () => {
    const previous = fakeDatabase();
    willOpen(previous);
    await openDiverDatabase(DIVER_ID);
    willOpen(fakeDatabase());

    await openDiverDatabase(OTHER_DIVER_ID);

    expect(previous.closeAsync).toHaveBeenCalled();
    expect(openDiverId()).toBe(OTHER_DIVER_ID);
  });
});

describe('databaseBackupStatus', () => {
  it('reports the directory and its backup flag', () => {
    expect(databaseBackupStatus()).toEqual({
      directory: '/sandbox/Documents/SQLite',
      excludedFromBackup: true,
    });
  });
});
