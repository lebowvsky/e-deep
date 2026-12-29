import { Directory } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';

import { InvalidDiverIdError } from '@/shared/lib/diverId';
import {
  drawDatabaseKey,
  readDatabaseKey,
  SecureStoreError,
  writeDatabaseKey,
} from '@/shared/lib/secureStore/secureStore';

import { excludeFromBackup } from '../../../../modules/device-privacy';
import {
  closeDiverDatabase,
  DatabaseKeyMismatchError,
  DatabaseNotEncryptedError,
  DatabasePurgingError,
  databaseBackupStatus,
  openDiverDatabase,
  openDiverId,
  storedDatabaseDivers,
  UnreadableDatabaseResetError,
  withOpeningsRefused,
} from './database';
import { DatabaseTooRecentError, SCHEMA_VERSION } from './migrations';
import { ConnectionClosingError, inTransaction } from './transaction';

jest.mock('../../../../modules/device-privacy');
jest.mock('@/shared/lib/secureStore/secureStore', () => {
  const actual: typeof import('@/shared/lib/secureStore/secureStore') = jest.requireActual(
    '@/shared/lib/secureStore/secureStore',
  );
  return {
    SecureStoreError: actual.SecureStoreError,
    readDatabaseKey: jest.fn(),
    drawDatabaseKey: jest.fn(),
    writeDatabaseKey: jest.fn(),
  };
});
const mockDirectory = { exists: true, names: [] as string[] };
jest.mock('expo-file-system', () => ({
  Directory: jest.fn(() => ({
    exists: mockDirectory.exists,
    list: () => mockDirectory.names.map((name) => ({ name })),
  })),
}));
jest.mock('expo-sqlite', () => ({
  defaultDatabaseDirectory: '/sandbox/Documents/SQLite',
  openDatabaseAsync: jest.fn(),
  deleteDatabaseAsync: jest.fn(() => Promise.resolve()),
}));

const DIVER_ID = '0193f3a8-7c2e-7a41-9b2d-5e8f1c3a6d40';
const OTHER_DIVER_ID = '0193f3a8-7c2e-7a41-9b2d-5e8f1c3a6d41';
const KEY = '0f'.repeat(32);
const NEW_KEY = 'a1'.repeat(32);
/** What expo-sqlite 58 rejects with when the key does not read the file (iOS wording). */
const NOT_A_DATABASE = `Calling the 'prepareAsync' function has failed\n→ Caused by: Error code 26: file is not a database`;

// `cipherRow`: the row of `PRAGMA cipher_version`; SQLite without SQLCipher returns none.
// `masterRead`: the first read of the file, which fails with a wrong key. `schemaVersion`: by default
// up to date, so that only the tests of the migration run its scripts.
function fakeDatabase(
  cipherRow: unknown = { cipher_version: '4.6.1 community' },
  masterRead: () => Promise<unknown> = () => Promise.resolve({ 'count(*)': 0 }),
  schemaVersion = SCHEMA_VERSION,
) {
  return {
    execAsync: jest.fn<Promise<void>, [string]>(() => Promise.resolve()),
    getFirstAsync: jest.fn<Promise<unknown>, [string]>((sql) => {
      if (sql === 'PRAGMA cipher_version') return Promise.resolve(cipherRow);
      if (sql === 'PRAGMA user_version') return Promise.resolve({ user_version: schemaVersion });
      return masterRead();
    }),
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
  jest.mocked(readDatabaseKey).mockResolvedValue(KEY);
  jest.mocked(drawDatabaseKey).mockReturnValue(NEW_KEY);
  jest.mocked(writeDatabaseKey).mockResolvedValue(undefined);
});

/** The rank of the last SQL statement run on `database`. */
function lastStatementOrder(database: FakeDatabase): number {
  return Math.max(
    ...database.execAsync.mock.invocationCallOrder,
    ...database.getFirstAsync.mock.invocationCallOrder,
  );
}

describe('storedDatabaseDivers', () => {
  it('reads the divers in the names of the database files, and nothing else', () => {
    mockDirectory.names = [
      `diver-${DIVER_ID}.db`,
      `diver-${DIVER_ID}.db-wal`,
      `diver-${OTHER_DIVER_ID}.db`,
      'diver-someone.db',
      'other.db',
    ];

    expect(storedDatabaseDivers()).toEqual([DIVER_ID, OTHER_DIVER_ID]);
    expect(Directory).toHaveBeenCalledWith('file:///sandbox/Documents/SQLite');
  });

  it('finds none before the first database', () => {
    mockDirectory.exists = false;

    expect(storedDatabaseDivers()).toEqual([]);
    mockDirectory.exists = true;
  });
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
      'PRAGMA user_version',
    ]);
    expect(database.execAsync.mock.calls.map(([sql]) => sql)).toEqual([
      `PRAGMA key = "x'${KEY}'";`,
      'PRAGMA journal_mode = WAL;',
      'PRAGMA foreign_keys = ON;',
    ]);
    expect(database.closeAsync).not.toHaveBeenCalled();
  });

  it('creates the schema of a new file, after the key and the checks', async () => {
    const database = fakeDatabase(undefined, undefined, 0);
    willOpen(database);

    await openDiverDatabase(DIVER_ID);

    expect(database.execAsync.mock.calls.map(([sql]) => sql)).toEqual([
      `PRAGMA key = "x'${KEY}'";`,
      'PRAGMA journal_mode = WAL;',
      'PRAGMA foreign_keys = ON;',
      'BEGIN IMMEDIATE;',
      expect.stringContaining('CREATE TABLE sites'),
      'PRAGMA user_version = 1;',
      'COMMIT;',
      'BEGIN IMMEDIATE;',
      expect.stringContaining('CREATE TABLE profile'),
      'PRAGMA user_version = 2;',
      'COMMIT;',
      'BEGIN IMMEDIATE;',
      expect.stringContaining('CREATE TABLE form_drafts'),
      'PRAGMA user_version = 3;',
      'COMMIT;',
      'BEGIN IMMEDIATE;',
      expect.stringContaining('ADD COLUMN written_at'),
      'PRAGMA user_version = 4;',
      'COMMIT;',
      'BEGIN IMMEDIATE;',
      expect.stringContaining('CREATE TABLE site_merges'),
      'PRAGMA user_version = 5;',
      'COMMIT;',
    ]);
  });

  it('closes and refuses, without deleting it, a file written by a newer app', async () => {
    const database = fakeDatabase(undefined, undefined, SCHEMA_VERSION + 1);
    willOpen(database);

    await expect(openDiverDatabase(DIVER_ID)).rejects.toThrow(DatabaseTooRecentError);
    expect(database.closeAsync).toHaveBeenCalled();
    expect(SQLite.deleteDatabaseAsync).not.toHaveBeenCalled();
    expect(openDiverId()).toBeNull();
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
    const database = fakeDatabase(undefined, () => Promise.reject(new Error(NOT_A_DATABASE)));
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

  it.each([
    ['busy', 'Error code 5: database is locked'],
    ['I/O', 'Error code 10: disk I/O error'],
    ['full disk', 'Error code 13: database or disk is full'],
  ])(
    'passes on another failure of the first read (%s), never as a key mismatch',
    async (_case, message) => {
      const database = fakeDatabase(undefined, () => Promise.reject(new Error(message)));
      willOpen(database);

      const error: unknown = await openDiverDatabase(DIVER_ID).catch((caught: unknown) => caught);

      expect(error).not.toBeInstanceOf(DatabaseKeyMismatchError);
      expect(error).toHaveProperty('message', message);
      expect(database.closeAsync).toHaveBeenCalled();
      expect(SQLite.deleteDatabaseAsync).not.toHaveBeenCalled();
    },
  );

  it('does not create the file when the key cannot be read', async () => {
    jest.mocked(readDatabaseKey).mockRejectedValueOnce(new Error('keychain'));

    await expect(openDiverDatabase(DIVER_ID)).rejects.toThrow('keychain');
    expect(SQLite.openDatabaseAsync).not.toHaveBeenCalled();
  });

  it('never writes nor replaces a stored key, even one that does not read the file', async () => {
    willOpen(fakeDatabase(undefined, () => Promise.reject(new Error(NOT_A_DATABASE))));

    await expect(openDiverDatabase(DIVER_ID)).rejects.toThrow(DatabaseKeyMismatchError);
    expect(drawDatabaseKey).not.toHaveBeenCalled();
    expect(writeDatabaseKey).not.toHaveBeenCalled();
    expect(SQLite.deleteDatabaseAsync).not.toHaveBeenCalled();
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

describe('a purge and the open database', () => {
  it('refuses every opening until the purge settles, even a failed one', async () => {
    let fail: (error: Error) => void = () => undefined;
    const purge = withOpeningsRefused(
      () =>
        new Promise((_resolve, reject) => {
          fail = reject;
        }),
    );

    await expect(openDiverDatabase(DIVER_ID)).rejects.toBeInstanceOf(DatabasePurgingError);
    expect(SQLite.openDatabaseAsync).not.toHaveBeenCalled();
    fail(new Error('disk I/O error'));
    await expect(purge).rejects.toThrow('disk I/O error');

    willOpen(fakeDatabase());
    await expect(openDiverDatabase(DIVER_ID)).resolves.toBeDefined();
  });

  it('waits for an opening in progress, its key written, before closing', async () => {
    jest.mocked(readDatabaseKey).mockResolvedValueOnce(null);
    const database = fakeDatabase();
    willOpen(database);

    const opening = openDiverDatabase(DIVER_ID);
    await closeDiverDatabase();
    await opening;

    expect(database.closeAsync).toHaveBeenCalledTimes(1);
    expect(database.closeAsync.mock.invocationCallOrder[0]).toBeGreaterThan(
      jest.mocked(writeDatabaseKey).mock.invocationCallOrder.at(-1) ?? Number.NaN,
    );
  });

  it('closes after the running transaction, and takes no more', async () => {
    const database = fakeDatabase();
    willOpen(database);
    const connection = await openDiverDatabase(DIVER_ID);
    let finish: () => void = () => undefined;
    const running = inTransaction(
      connection,
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    // Lets the transaction begin.
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    const closed = closeDiverDatabase();
    await Promise.resolve();
    await Promise.resolve();
    await expect(inTransaction(connection, () => Promise.resolve())).rejects.toBeInstanceOf(
      ConnectionClosingError,
    );
    expect(database.closeAsync).not.toHaveBeenCalled();

    finish();
    await Promise.all([running, closed]);
    expect(database.closeAsync).toHaveBeenCalledTimes(1);
    expect(database.execAsync.mock.calls.at(-1)).toEqual(['COMMIT;']);
  });
});

describe('openDiverDatabase without a stored key', () => {
  beforeEach(() => {
    jest.mocked(readDatabaseKey).mockResolvedValue(null);
  });

  it('checks the file with a key drawn in memory, and stores it after the last statement', async () => {
    const database = fakeDatabase(undefined, undefined, 0);
    willOpen(database);

    await expect(openDiverDatabase(DIVER_ID)).resolves.toBe(database);

    expect(database.execAsync.mock.calls[0]).toEqual([`PRAGMA key = "x'${NEW_KEY}'";`]);
    expect(writeDatabaseKey).toHaveBeenCalledWith(NEW_KEY);
    expect(jest.mocked(writeDatabaseKey).mock.invocationCallOrder[0]).toBeGreaterThan(
      lastStatementOrder(database),
    );
    expect(database.closeAsync).not.toHaveBeenCalled();
  });

  it.each([
    ['the database is not encrypted', fakeDatabase(null), DatabaseNotEncryptedError],
    [
      'the first read fails',
      fakeDatabase(undefined, () => Promise.reject(new Error('Error code 10: disk I/O error'))),
      Error,
    ],
  ])('stores no key when %s', async (_case, database, errorClass) => {
    willOpen(database);

    await expect(openDiverDatabase(DIVER_ID)).rejects.toBeInstanceOf(errorClass);
    expect(writeDatabaseKey).not.toHaveBeenCalled();
    expect(database.closeAsync).toHaveBeenCalled();
  });

  it('closes the database and fails typed when the key cannot be stored', async () => {
    const database = fakeDatabase();
    willOpen(database);
    jest
      .mocked(writeDatabaseKey)
      .mockRejectedValueOnce(new SecureStoreError('write', 'databaseKey'));

    await expect(openDiverDatabase(DIVER_ID)).rejects.toBeInstanceOf(SecureStoreError);
    expect(database.closeAsync).toHaveBeenCalled();
    expect(openDiverId()).toBeNull();
  });

  it('replaces once, with the same key, a file left without its key', async () => {
    const orphan = fakeDatabase(undefined, () => Promise.reject(new Error(NOT_A_DATABASE)));
    const replacement = fakeDatabase();
    willOpen(orphan);
    willOpen(replacement);

    await expect(openDiverDatabase(DIVER_ID)).resolves.toBe(replacement);

    expect(orphan.closeAsync).toHaveBeenCalled();
    expect(SQLite.deleteDatabaseAsync).toHaveBeenCalledWith(`diver-${DIVER_ID}.db`);
    expect(jest.mocked(SQLite.deleteDatabaseAsync).mock.invocationCallOrder[0]).toBeGreaterThan(
      orphan.closeAsync.mock.invocationCallOrder[0] ?? Number.NaN,
    );
    expect(replacement.execAsync.mock.calls[0]).toEqual([`PRAGMA key = "x'${NEW_KEY}'";`]);
    expect(drawDatabaseKey).toHaveBeenCalledTimes(1);
    expect(writeDatabaseKey).toHaveBeenCalledWith(NEW_KEY);
  });

  it('gives up after one replacement, storing no key', async () => {
    willOpen(fakeDatabase(undefined, () => Promise.reject(new Error(NOT_A_DATABASE))));
    willOpen(fakeDatabase(undefined, () => Promise.reject(new Error(NOT_A_DATABASE))));

    await expect(openDiverDatabase(DIVER_ID)).rejects.toThrow(DatabaseKeyMismatchError);
    expect(SQLite.openDatabaseAsync).toHaveBeenCalledTimes(2);
    expect(SQLite.deleteDatabaseAsync).toHaveBeenCalledTimes(1);
    expect(writeDatabaseKey).not.toHaveBeenCalled();
  });

  it('fails typed, without naming the file, when the file left without its key cannot be deleted', async () => {
    willOpen(fakeDatabase(undefined, () => Promise.reject(new Error(NOT_A_DATABASE))));
    jest
      .mocked(SQLite.deleteDatabaseAsync)
      .mockRejectedValueOnce(
        new Error(`Unable to delete the database file for diver-${DIVER_ID}.db`),
      );

    const error: unknown = await openDiverDatabase(DIVER_ID).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(UnreadableDatabaseResetError);
    expect(error).not.toHaveProperty('message', expect.stringContaining(DIVER_ID));
    expect(SQLite.openDatabaseAsync).toHaveBeenCalledTimes(1);
    expect(writeDatabaseKey).not.toHaveBeenCalled();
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
