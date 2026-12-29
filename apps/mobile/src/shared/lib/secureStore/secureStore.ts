// The only access to expo-secure-store (D57): session token, database key, current diver id and lock.
// Every entry is written `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`: readable in the background after the
// first unlock (sync), never restored from a backup nor migrated to another device.
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { assertDiverId, isDiverId } from '@/shared/lib/diverId';
import { isSessionToken } from '@/shared/lib/sessionToken';

/** The entries of SecureStore, by role. The values are the stored keys. */
const ENTRY = {
  token: 'session.token',
  databaseKey: 'db.key',
  diverId: 'diver.id',
  lock: 'session.lock',
} as const;

type Entry = keyof typeof ENTRY;

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

const DATABASE_KEY_BYTES = 32;
const DATABASE_KEY_FORMAT = /^[0-9a-f]{64}$/;

/** SecureStore failed. The message names the entry, never its value. */
export class SecureStoreError extends Error {
  override readonly name = 'SecureStoreError';
  constructor(operation: 'read' | 'write' | 'delete', entry: Entry) {
    super(`SecureStore ${operation} failed: ${entry}`);
  }
}

/** A stored value has not the expected format. The message names the entry, never its value. */
export class MalformedSecureValueError extends Error {
  override readonly name = 'MalformedSecureValueError';
  constructor(entry: Entry) {
    super(`Malformed value in SecureStore: ${entry}`);
  }
}

// The native error is dropped on purpose: its message may quote what was being stored.
async function read(entry: Entry): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(ENTRY[entry], OPTIONS);
  } catch {
    throw new SecureStoreError('read', entry);
  }
}

async function write(entry: Entry, value: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(ENTRY[entry], value, OPTIONS);
  } catch {
    throw new SecureStoreError('write', entry);
  }
}

async function remove(entry: Entry): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(ENTRY[entry], OPTIONS);
  } catch {
    throw new SecureStoreError('delete', entry);
  }
}

/**
 * The session token (`edm_…`), or `null` when signed out.
 * @throws MalformedSecureValueError when the stored value is not a session token.
 */
export async function readToken(): Promise<string | null> {
  const value = await read('token');
  if (value !== null && !isSessionToken(value)) throw new MalformedSecureValueError('token');
  return value;
}

export function writeToken(token: string): Promise<void> {
  return write('token', token);
}

/** Deletes the session token alone: the first step of a purge (see `purgeLocalData`). */
export function clearToken(): Promise<void> {
  return remove('token');
}

/** Any other value counts as a lock too: only its absence tells there is none. */
const LOCKED = '1';

/**
 * Whether the session expired with its data kept: it stays hidden until the same diver signs in
 * again. Without a token, this is what tells such data from what a failed purge left behind.
 */
export async function isLocked(): Promise<boolean> {
  return (await read('lock')) !== null;
}

export function writeLock(): Promise<void> {
  return write('lock', LOCKED);
}

export function clearLock(): Promise<void> {
  return remove('lock');
}

/**
 * The id of the diver whose database lives on the device, or `null`.
 * @throws MalformedSecureValueError when the stored value is not a lowercase UUID.
 */
export async function readDiverId(): Promise<string | null> {
  const value = await read('diverId');
  if (value !== null && !isDiverId(value)) throw new MalformedSecureValueError('diverId');
  return value;
}

/** @throws InvalidDiverIdError when `diverId` is not a lowercase UUID. */
export async function writeDiverId(diverId: string): Promise<void> {
  await write('diverId', assertDiverId(diverId));
}

/**
 * The stored SQLCipher key (64 lowercase hex characters), or `null` when none is stored.
 * @throws MalformedSecureValueError when the stored key is malformed: never replaced silently, a new
 * key would leave the existing database unreadable without anyone noticing.
 */
export async function readDatabaseKey(): Promise<string | null> {
  const stored = await read('databaseKey');
  if (stored !== null && !DATABASE_KEY_FORMAT.test(stored)) {
    throw new MalformedSecureValueError('databaseKey');
  }
  return stored;
}

/**
 * A new SQLCipher key, 32 random bytes as 64 lowercase hex characters, in memory only: it is stored
 * by `writeDatabaseKey` once it has opened the database (see `openDiverDatabase`).
 */
export function drawDatabaseKey(): string {
  return toHex(getRandomBytes(DATABASE_KEY_BYTES));
}

/** @throws MalformedSecureValueError when `key` is not a key drawn by `drawDatabaseKey`. */
export async function writeDatabaseKey(key: string): Promise<void> {
  if (!DATABASE_KEY_FORMAT.test(key)) throw new MalformedSecureValueError('databaseKey');
  await write('databaseKey', key);
}

/**
 * Deletes every entry: the lock and the token first, so the session ends even if a later step
 * fails; the database key last (see `purgeLocalData`).
 */
export async function clearSecureStore(): Promise<void> {
  await remove('lock');
  await remove('token');
  await remove('diverId');
  await remove('databaseKey');
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
