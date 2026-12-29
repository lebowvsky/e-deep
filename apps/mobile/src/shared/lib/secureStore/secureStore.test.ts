import * as SecureStore from 'expo-secure-store';

import { InvalidDiverIdError } from '@/shared/lib/diverId';

import {
  clearSecureStore,
  clearToken,
  MalformedSecureValueError,
  readDiverId,
  clearLock,
  drawDatabaseKey,
  isLocked,
  readDatabaseKey,
  readToken,
  SecureStoreError,
  writeDatabaseKey,
  writeDiverId,
  writeLock,
  writeToken,
} from './secureStore';

const mockStore = new Map<string, string>();
const mockRandomBytes = jest.fn<Uint8Array, [number]>();

jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 5,
  getItemAsync: jest.fn((key: string) => Promise.resolve(mockStore.get(key) ?? null)),
  setItemAsync: jest.fn((key: string, value: string) => {
    mockStore.set(key, value);
    return Promise.resolve();
  }),
  deleteItemAsync: jest.fn((key: string) => {
    mockStore.delete(key);
    return Promise.resolve();
  }),
}));

jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) => mockRandomBytes(count),
}));

const DIVER_ID = '0193f3a8-7c2e-7a41-9b2d-5e8f1c3a6d40';
/** `edm_` + 43 base64url characters, like a real token. */
const TOKEN = `edm_${'Ab3_-'.repeat(8)}Ab3`;
const THIS_DEVICE_ONLY = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

beforeEach(() => {
  mockStore.clear();
  jest.clearAllMocks();
  mockRandomBytes.mockImplementation((count) => Uint8Array.from({ length: count }, (_, i) => i));
});

describe('secureStore', () => {
  it('writes every entry AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY (D57)', async () => {
    await writeToken(TOKEN);
    await writeDiverId(DIVER_ID);
    await writeDatabaseKey(drawDatabaseKey());

    const writes = jest.mocked(SecureStore.setItemAsync).mock.calls;
    expect(writes).toHaveLength(3);
    for (const [, , options] of writes) expect(options).toEqual(THIS_DEVICE_ONLY);
  });

  it('reads back the token and the diver id', async () => {
    await writeToken(TOKEN);
    await writeDiverId(DIVER_ID);

    await expect(readToken()).resolves.toBe(TOKEN);
    await expect(readDiverId()).resolves.toBe(DIVER_ID);
  });

  it('reads null when nothing is stored', async () => {
    await expect(readToken()).resolves.toBeNull();
    await expect(readDiverId()).resolves.toBeNull();
  });

  it('refuses to store a diver id that is not a lowercase UUID', async () => {
    await expect(writeDiverId('../diver')).rejects.toThrow(InvalidDiverIdError);
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });

  it('reports a malformed stored diver id', async () => {
    mockStore.set('diver.id', 'not-a-uuid');
    await expect(readDiverId()).rejects.toThrow(MalformedSecureValueError);
  });

  describe('database key', () => {
    it('draws a key of 64 lowercase hex characters from 32 random bytes, storing nothing', () => {
      const key = drawDatabaseKey();

      expect(mockRandomBytes).toHaveBeenCalledWith(32);
      expect(key).toMatch(/^[0-9a-f]{64}$/);
      expect(key.startsWith('000102030405')).toBe(true);
      expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
    });

    it('reads null when no key is stored, then the key once written', async () => {
      await expect(readDatabaseKey()).resolves.toBeNull();
      const key = drawDatabaseKey();

      await writeDatabaseKey(key);

      expect(mockStore.get('db.key')).toBe(key);
      await expect(readDatabaseKey()).resolves.toBe(key);
      expect(mockRandomBytes).toHaveBeenCalledTimes(1);
    });

    it.each(['AB'.repeat(32), 'ab'.repeat(31), 'zz'.repeat(32), ''])(
      'refuses a malformed stored key (%p) and never replaces it',
      async (stored) => {
        mockStore.set('db.key', stored);

        await expect(readDatabaseKey()).rejects.toThrow(MalformedSecureValueError);
        expect(mockStore.get('db.key')).toBe(stored);
        expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
      },
    );

    it('refuses to write a malformed key', async () => {
      await expect(writeDatabaseKey('not-a-key')).rejects.toThrow(MalformedSecureValueError);
      expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
    });

    it('reports a failed write typed, without the key', async () => {
      const key = drawDatabaseKey();
      jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error(`refused ${key}`));

      const error: unknown = await writeDatabaseKey(key).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(SecureStoreError);
      expect(error).toHaveProperty('message', 'SecureStore write failed: databaseKey');
    });
  });

  it('keeps a lock until it is cleared, whatever its value', async () => {
    await expect(isLocked()).resolves.toBe(false);
    await writeLock();
    await expect(isLocked()).resolves.toBe(true);
    await clearLock();
    await expect(isLocked()).resolves.toBe(false);

    mockStore.set('session.lock', '');
    await expect(isLocked()).resolves.toBe(true);
  });

  it('clears every entry, the database key last', async () => {
    await writeToken(TOKEN);
    await writeDiverId(DIVER_ID);
    await writeDatabaseKey(drawDatabaseKey());
    await writeLock();

    await clearSecureStore();

    expect(mockStore.size).toBe(0);
    expect(jest.mocked(SecureStore.deleteItemAsync).mock.calls.map(([key]) => key)).toEqual([
      'session.lock',
      'session.token',
      'diver.id',
      'db.key',
    ]);
  });

  it('reports a malformed stored token without quoting it', async () => {
    mockStore.set('session.token', 'edm_too-short');

    const error: unknown = await readToken().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(MalformedSecureValueError);
    expect(error).toHaveProperty('message', 'Malformed value in SecureStore: token');
  });

  it('clears the token alone', async () => {
    await writeToken(TOKEN);
    await writeDiverId(DIVER_ID);
    await writeDatabaseKey(drawDatabaseKey());

    await clearToken();

    expect(mockStore.has('session.token')).toBe(false);
    expect(mockStore.has('diver.id')).toBe(true);
    expect(mockStore.has('db.key')).toBe(true);
  });

  it('never puts the token in an error message', async () => {
    jest
      .mocked(SecureStore.setItemAsync)
      .mockRejectedValueOnce(new Error(`Keychain refused ${TOKEN}`));

    const error: unknown = await writeToken(TOKEN).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(SecureStoreError);
    expect(error).toHaveProperty('message', 'SecureStore write failed: token');
    expect(error).not.toHaveProperty('cause');
  });
});
