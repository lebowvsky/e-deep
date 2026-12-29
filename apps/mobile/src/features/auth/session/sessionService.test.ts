import { isRecord } from '@e-deep/client/guards';

import {
  DatabaseKeyMismatchError,
  DatabaseNotEncryptedError,
  openDiverDatabase,
} from '@/shared/lib/db/database';
import {
  closeLocalData,
  DatabasePurgeError,
  hasLeftoverData,
  purgeLocalData,
  switchDiver,
} from '@/shared/lib/db/purge';
import {
  MalformedSecureValueError,
  clearLock,
  clearToken,
  isLocked,
  readDatabaseKey,
  readDiverId,
  readToken,
  SecureStoreError,
  writeLock,
  writeToken,
} from '@/shared/lib/secureStore/secureStore';

import { readStoredProfile } from '@/shared/lib/localStore/storedProfile';

import {
  API_BASE_URL,
  restoreApiBaseUrl,
  setApiBaseUrl,
  authorizationOf,
  DIVER_ID,
  EMAIL,
  fakeFetch,
  jsonResponse,
  loginResponse,
  meResponse,
  OTHER_DIVER_ID,
  PASSWORD,
  TOKEN,
  type FakeRoutes,
} from '../testing/sessionFixtures';
import { toStoredProfile } from '../api/sessionMe';
import { openFakeDatabase } from '../testing/fakeDevice';
import {
  checkSession,
  restoreSession,
  signInDiver,
  SignOutError,
  signOutDiver,
} from './sessionService';

jest.mock('@/shared/lib/mapCache');
jest.mock('@/shared/config/variant', () => ({ appVariant: () => 'production' }));
jest.mock('@/shared/lib/secureStore/secureStore', () => {
  const actual: typeof import('@/shared/lib/secureStore/secureStore') = jest.requireActual(
    '@/shared/lib/secureStore/secureStore',
  );
  return {
    MalformedSecureValueError: actual.MalformedSecureValueError,
    SecureStoreError: actual.SecureStoreError,
    readToken: jest.fn(),
    writeToken: jest.fn(),
    readDiverId: jest.fn(),
    readDatabaseKey: jest.fn(),
    clearToken: jest.fn(),
    isLocked: jest.fn(),
    writeLock: jest.fn(),
    clearLock: jest.fn(),
  };
});
jest.mock('@/shared/lib/db/database', () => {
  const actual: typeof import('@/shared/lib/db/database') = jest.requireActual(
    '@/shared/lib/db/database',
  );
  return {
    DatabaseKeyMismatchError: actual.DatabaseKeyMismatchError,
    DatabaseNotEncryptedError: actual.DatabaseNotEncryptedError,
    openDiverDatabase: jest.fn(),
  };
});
jest.mock('@/shared/lib/db/purge', () => {
  const actual: typeof import('@/shared/lib/db/purge') =
    jest.requireActual('@/shared/lib/db/purge');
  return {
    DatabasePurgeError: actual.DatabasePurgeError,
    closeLocalData: jest.fn(),
    hasLeftoverData: jest.fn(),
    purgeLocalData: jest.fn(),
    switchDiver: jest.fn(),
  };
});
jest.mock('../../../../modules/device-privacy');

/** No diver change to confirm in these tests. */
const neverAsked = () => Promise.reject(new Error('unexpected diver change'));

let fetchSpy: jest.SpiedFunction<typeof fetch>;

function answer(routes: FakeRoutes): void {
  fetchSpy.mockImplementation(fakeFetch(routes));
}
const ok = (status: number, body?: unknown, headers?: Record<string, string>) => () =>
  Promise.resolve(jsonResponse(status, body, headers));

const fetchedUrls = () => fetchSpy.mock.calls.map(([url]) => url);

const callOrder = (fn: (...args: never[]) => unknown) =>
  jest.mocked(fn).mock.invocationCallOrder[0] ?? Number.NaN;

/** Everything a failed sign-in may show: the messages of the error and of its causes. */
function messagesOf(error: unknown): string[] {
  const messages: string[] = [];
  let current = error;
  while (current instanceof Error) {
    messages.push(current.message);
    current = current.cause;
  }
  return messages;
}

async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected a failure');
}

beforeEach(() => {
  jest.clearAllMocks();
  setApiBaseUrl(API_BASE_URL);
  fetchSpy = jest.spyOn(globalThis, 'fetch');
  jest.mocked(readToken).mockResolvedValue(null);
  jest.mocked(readDiverId).mockResolvedValue(DIVER_ID);
  jest.mocked(writeToken).mockResolvedValue(undefined);
  jest.mocked(readDatabaseKey).mockResolvedValue('0f'.repeat(32));
  jest.mocked(isLocked).mockResolvedValue(false);
  jest.mocked(clearToken).mockResolvedValue(undefined);
  jest.mocked(writeLock).mockResolvedValue(undefined);
  jest.mocked(clearLock).mockResolvedValue(undefined);
  jest.mocked(closeLocalData).mockResolvedValue(undefined);
  jest.mocked(switchDiver).mockResolvedValue(undefined);
  jest.mocked(purgeLocalData).mockResolvedValue(undefined);
  jest.mocked(hasLeftoverData).mockResolvedValue(false);
  jest.mocked(openDiverDatabase).mockReset();
  jest.mocked(openDiverDatabase).mockImplementation(() => openFakeDatabase());
});

afterEach(() => {
  fetchSpy.mockRestore();
  restoreApiBaseUrl();
});

describe('signInDiver', () => {
  it('stores the diver id, opens the database, then writes the token', async () => {
    answer({ 'POST mobile/auth/login': ok(200, loginResponse()) });

    const opened = await signInDiver(EMAIL, PASSWORD, neverAsked);
    if (opened === null) throw new Error('expected an open session');
    const { me, connection } = opened;

    expect(me.diver.firstName).toBe('Léa');
    expect(switchDiver).toHaveBeenCalledWith(DIVER_ID);
    expect(openDiverDatabase).toHaveBeenCalledWith(DIVER_ID);
    expect(writeToken).toHaveBeenCalledWith(TOKEN);
    expect(callOrder(switchDiver)).toBeLessThan(callOrder(openDiverDatabase));
    expect(callOrder(openDiverDatabase)).toBeLessThan(callOrder(writeToken));
    expect(purgeLocalData).not.toHaveBeenCalled();
    // The profile the next launch needs, without the email nor the last name.
    expect(await readStoredProfile(connection, isRecord)).toEqual(toStoredProfile(meResponse()));
  });

  it('sends the credentials as JSON, without Authorization', async () => {
    answer({ 'POST mobile/auth/login': ok(200, loginResponse()) });

    await signInDiver(EMAIL, PASSWORD, neverAsked);

    const init = fetchSpy.mock.calls[0]?.[1];
    expect(init?.body).toBe(JSON.stringify({ email: EMAIL, password: PASSWORD }));
    expect(authorizationOf(init)).toBeUndefined();
  });

  it('purges and writes no token when the database is not encrypted', async () => {
    answer({ 'POST mobile/auth/login': ok(200, loginResponse()) });
    jest.mocked(openDiverDatabase).mockRejectedValue(new DatabaseNotEncryptedError());

    await expect(signInDiver(EMAIL, PASSWORD, neverAsked)).rejects.toBeInstanceOf(
      DatabaseNotEncryptedError,
    );
    expect(writeToken).not.toHaveBeenCalled();
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });

  it('revokes the new session on the API when a step after the sign-in fails', async () => {
    answer({
      'POST mobile/auth/login': ok(200, loginResponse()),
      'POST mobile/auth/logout': ok(204),
    });
    jest.mocked(openDiverDatabase).mockRejectedValue(new DatabaseNotEncryptedError());

    await expect(signInDiver(EMAIL, PASSWORD, neverAsked)).rejects.toBeInstanceOf(
      DatabaseNotEncryptedError,
    );
    // The sign-in, then the revocation.
    expect(fetchSpy.mock.calls[1]?.[0]).toBe(`${API_BASE_URL}/mobile/auth/logout`);
    expect(authorizationOf(fetchSpy.mock.calls[1]?.[1])).toBe(`Bearer ${TOKEN}`);
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });

  it('still purges when revoking the new session fails', async () => {
    answer({
      'POST mobile/auth/login': ok(200, loginResponse()),
      'POST mobile/auth/logout': ok(500),
    });
    jest.mocked(openDiverDatabase).mockRejectedValue(new DatabaseNotEncryptedError());

    await expect(signInDiver(EMAIL, PASSWORD, neverAsked)).rejects.toBeInstanceOf(
      DatabaseNotEncryptedError,
    );
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });

  it('stores nothing when the answer is off contract', async () => {
    answer({ 'POST mobile/auth/login': ok(200, { ...loginResponse(), token: 'not-a-token' }) });

    await expect(signInDiver(EMAIL, PASSWORD, neverAsked)).rejects.toMatchObject({
      kind: 'invalid-response',
    });
    expect(switchDiver).not.toHaveBeenCalled();
    expect(openDiverDatabase).not.toHaveBeenCalled();
    expect(writeToken).not.toHaveBeenCalled();
  });

  it('revokes the session an answer off contract opened, storing nothing', async () => {
    answer({
      'POST mobile/auth/login': ok(200, { ...loginResponse(), me: null }),
      'POST mobile/auth/logout': ok(204),
    });

    const error = await failureOf(signInDiver(EMAIL, PASSWORD, neverAsked));

    expect(error).toMatchObject({ kind: 'invalid-response' });
    expect(fetchSpy.mock.calls[1]?.[0]).toBe(`${API_BASE_URL}/mobile/auth/logout`);
    expect(authorizationOf(fetchSpy.mock.calls[1]?.[1])).toBe(`Bearer ${TOKEN}`);
    for (const message of messagesOf(error)) expect(message).not.toContain(TOKEN);
    expect(switchDiver).not.toHaveBeenCalled();
    expect(writeToken).not.toHaveBeenCalled();
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it('revokes nothing when the answer off contract has no well-formed token', async () => {
    answer({ 'POST mobile/auth/login': ok(200, { ...loginResponse(), token: 'not-a-token' }) });

    await expect(signInDiver(EMAIL, PASSWORD, neverAsked)).rejects.toMatchObject({
      kind: 'invalid-response',
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it.each<[string, FakeRoutes]>([
    ['a 401', { 'POST mobile/auth/login': ok(401, { code: 'invalid-credentials' }) }],
    [
      'a 429',
      { 'POST mobile/auth/login': ok(429, { code: 'too-many-attempts' }, { 'Retry-After': '30' }) },
    ],
    ['a 500', { 'POST mobile/auth/login': ok(500) }],
    ['no network', {}],
    [
      'a body off contract',
      { 'POST mobile/auth/login': ok(200, { ...loginResponse(), me: null }) },
    ],
  ])('never puts the email, the password nor the token in an error (%s)', async (_case, routes) => {
    answer(routes);

    const messages = messagesOf(await failureOf(signInDiver(EMAIL, PASSWORD, neverAsked)));

    expect(messages.length).toBeGreaterThan(0);
    for (const message of messages) {
      expect(message).not.toContain(EMAIL);
      expect(message).not.toContain(PASSWORD);
      expect(message).not.toContain(TOKEN);
    }
  });

  it('never puts the token in an error when the database fails', async () => {
    answer({ 'POST mobile/auth/login': ok(200, loginResponse()) });
    jest.mocked(openDiverDatabase).mockRejectedValue(new DatabaseNotEncryptedError());

    const messages = messagesOf(await failureOf(signInDiver(EMAIL, PASSWORD, neverAsked)));

    for (const message of messages) expect(message).not.toContain(TOKEN);
  });
});

describe('signInDiver on the data of an expired session', () => {
  const LOGIN: FakeRoutes = {
    'POST mobile/auth/login': ok(200, loginResponse()),
    'POST mobile/auth/logout': ok(204),
  };

  beforeEach(() => {
    jest.mocked(isLocked).mockResolvedValue(true);
    answer(LOGIN);
  });

  it('gives the same diver their data back, unlocked once the token is written', async () => {
    await expect(signInDiver(EMAIL, PASSWORD, neverAsked)).resolves.not.toBeNull();

    expect(callOrder(writeToken)).toBeLessThan(callOrder(clearLock));
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it('keeps the data locked when the same diver’s sign-in fails on the device', async () => {
    jest.mocked(openDiverDatabase).mockRejectedValue(new Error('disk I/O error'));

    await expect(signInDiver(EMAIL, PASSWORD, neverAsked)).rejects.toThrow('disk I/O error');

    expect(purgeLocalData).not.toHaveBeenCalled();
    expect(clearLock).not.toHaveBeenCalled();
    expect(callOrder(writeLock)).toBeLessThan(callOrder(clearToken));
    expect(closeLocalData).toHaveBeenCalledTimes(1);
    expect(fetchedUrls()).toContain(`${API_BASE_URL}/mobile/auth/logout`);
  });

  it('purges the same diver’s data when it can never be read again', async () => {
    jest.mocked(openDiverDatabase).mockRejectedValue(new DatabaseKeyMismatchError());

    await expect(signInDiver(EMAIL, PASSWORD, neverAsked)).rejects.toThrow();
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });

  it('purges nothing when whose data it is cannot be read', async () => {
    jest.mocked(readDiverId).mockRejectedValue(new SecureStoreError('read', 'diverId'));

    await expect(signInDiver(EMAIL, PASSWORD, neverAsked)).rejects.toThrow(SecureStoreError);
    expect(switchDiver).not.toHaveBeenCalled();
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it('replaces another diver’s data once agreed', async () => {
    jest.mocked(readDiverId).mockResolvedValue(OTHER_DIVER_ID);
    const confirm = jest.fn(() => Promise.resolve(true));

    await expect(signInDiver(EMAIL, PASSWORD, confirm)).resolves.not.toBeNull();

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(callOrder(confirm)).toBeLessThan(callOrder(switchDiver));
  });

  it('revokes the new session and changes nothing when it is refused', async () => {
    jest.mocked(readDiverId).mockResolvedValue(OTHER_DIVER_ID);

    await expect(signInDiver(EMAIL, PASSWORD, () => Promise.resolve(false))).resolves.toBeNull();

    expect(authorizationOf(fetchSpy.mock.calls[1]?.[1])).toBe(`Bearer ${TOKEN}`);
    for (const change of [switchDiver, writeToken, clearLock, clearToken, purgeLocalData]) {
      expect(change).not.toHaveBeenCalled();
    }
  });

  it('asks too when the lock could not be written and the expired token is still there', async () => {
    jest.mocked(isLocked).mockResolvedValue(false);
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    jest.mocked(readDiverId).mockResolvedValue(OTHER_DIVER_ID);

    await expect(signInDiver(EMAIL, PASSWORD, () => Promise.resolve(false))).resolves.toBeNull();
    expect(switchDiver).not.toHaveBeenCalled();
  });
});

describe('restoreSession on an expired session', () => {
  beforeEach(() => {
    jest.mocked(isLocked).mockResolvedValue(true);
  });

  it('stays signed out with the data kept, and revokes a token left by a sign-in cut short', async () => {
    answer({ 'POST mobile/auth/logout': ok(204) });
    jest.mocked(readToken).mockResolvedValue(TOKEN);

    await expect(restoreSession(jest.fn())).resolves.toEqual({
      status: 'signed-out',
      lock: { unsyncedCount: 0 },
    });
    expect(closeLocalData).toHaveBeenCalledTimes(1);
    expect(purgeLocalData).not.toHaveBeenCalled();
    expect(clearToken).toHaveBeenCalledTimes(1);
    expect(fetchedUrls()).toEqual([`${API_BASE_URL}/mobile/auth/logout`]);
  });

  it.each([
    ['cannot be counted', new Error('database is locked')],
    ['cannot be read by this build', new DatabaseNotEncryptedError()],
  ])('keeps the data when it %s', async (_case, error) => {
    jest.mocked(openDiverDatabase).mockRejectedValue(error);

    await expect(restoreSession(jest.fn())).resolves.toEqual({
      status: 'signed-out',
      lock: { unsyncedCount: null },
    });
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it.each<[string, () => void]>([
    ['nobody’s', () => jest.mocked(readDiverId).mockResolvedValue(null)],
    ['left without its key', () => jest.mocked(readDatabaseKey).mockResolvedValue(null)],
    [
      'unreadable for ever',
      () => jest.mocked(openDiverDatabase).mockRejectedValue(new DatabaseKeyMismatchError()),
    ],
  ])('purges data that is %s', async (_case, arrange) => {
    arrange();

    await expect(restoreSession(jest.fn())).resolves.toEqual({ status: 'signed-out', lock: null });
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });
});

describe('restoreSession', () => {
  it('is signed out without a token, with no request', async () => {
    await expect(restoreSession(jest.fn())).resolves.toEqual({ status: 'signed-out', lock: null });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it('purges again, without a request, what a failed purge left without a token', async () => {
    jest.mocked(hasLeftoverData).mockResolvedValue(true);

    await expect(restoreSession(jest.fn())).resolves.toEqual({ status: 'signed-out', lock: null });
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('is signed out all the same when purging what was left fails', async () => {
    jest.mocked(hasLeftoverData).mockResolvedValue(true);
    jest.mocked(purgeLocalData).mockRejectedValue(new DatabasePurgeError());

    await expect(restoreSession(jest.fn())).resolves.toEqual({ status: 'signed-out', lock: null });
  });

  it('purges nothing without a token when what is stored cannot be read', async () => {
    jest.mocked(hasLeftoverData).mockRejectedValue(new SecureStoreError('read', 'diverId'));

    await expect(restoreSession(jest.fn())).resolves.toEqual({ status: 'signed-out', lock: null });
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it('signs in from the stored profile, with no request', async () => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    jest
      .mocked(openDiverDatabase)
      .mockImplementation(() => openFakeDatabase(toStoredProfile(meResponse())));

    await expect(restoreSession(jest.fn())).resolves.toMatchObject({
      status: 'signed-in',
      me: { diver: { id: DIVER_ID, firstName: 'Léa' } },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    [
      'another diver’s',
      toStoredProfile(meResponse({ diver: { ...meResponse().diver, id: OTHER_DIVER_ID } })),
    ],
    ['malformed', { diver: null }],
  ])('asks the API when the stored profile is %s, and replaces it', async (_case, profile) => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    const connection = await openFakeDatabase(profile);
    jest.mocked(openDiverDatabase).mockResolvedValue(connection);
    answer({ 'GET me': ok(200, meResponse()) });

    await expect(restoreSession(jest.fn())).resolves.toMatchObject({ status: 'signed-in' });
    expect(await readStoredProfile(connection, isRecord)).toEqual(toStoredProfile(meResponse()));
  });

  it('revokes the token and purges when no diver id goes with it', async () => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    jest.mocked(readDiverId).mockResolvedValue(null);
    answer({ 'POST mobile/auth/logout': ok(204) });

    await expect(restoreSession(jest.fn())).resolves.toEqual({ status: 'signed-out', lock: null });
    expect(fetchedUrls()).toEqual([`${API_BASE_URL}/mobile/auth/logout`]);
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });

  it('loads the identity with the Bearer and opens the database', async () => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    answer({ 'GET me': ok(200, meResponse()) });

    const restored = await restoreSession(jest.fn());

    expect(restored).toMatchObject({ status: 'signed-in', me: { diver: { firstName: 'Léa' } } });
    expect(authorizationOf(fetchSpy.mock.calls[0]?.[1])).toBe(`Bearer ${TOKEN}`);
    expect(openDiverDatabase).toHaveBeenCalledWith(DIVER_ID);
  });

  it('reports a 401 through onUnauthenticated', async () => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    answer({ 'GET me': ok(401, { code: 'unauthenticated' }) });
    const onUnauthenticated = jest.fn();

    await expect(restoreSession(onUnauthenticated)).resolves.toEqual({ status: 'session-ended' });
    expect(onUnauthenticated).toHaveBeenCalledTimes(1);
  });

  it('keeps the token when the API cannot be reached', async () => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    answer({});

    await expect(restoreSession(jest.fn())).resolves.toEqual({
      status: 'unavailable',
      reason: 'network',
    });
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it('revokes the token, then purges, when it is not the stored diver’s', async () => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    jest.mocked(readDiverId).mockResolvedValue(OTHER_DIVER_ID);
    answer({ 'GET me': ok(200, meResponse()), 'POST mobile/auth/logout': ok(204) });

    await expect(restoreSession(jest.fn())).resolves.toEqual({ status: 'signed-out', lock: null });
    expect(fetchSpy.mock.calls[1]?.[0]).toBe(`${API_BASE_URL}/mobile/auth/logout`);
    expect(authorizationOf(fetchSpy.mock.calls[1]?.[1])).toBe(`Bearer ${TOKEN}`);
    expect(fetchSpy.mock.invocationCallOrder[1]).toBeLessThan(callOrder(purgeLocalData));
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the key does not read the database', new DatabaseKeyMismatchError()],
    ['the stored key is malformed', new MalformedSecureValueError('databaseKey')],
  ])('revokes the token and purges when %s', async (_case, error) => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    answer({ 'POST mobile/auth/logout': ok(204) });
    jest.mocked(openDiverDatabase).mockRejectedValue(error);

    await expect(restoreSession(jest.fn())).resolves.toEqual({ status: 'signed-out', lock: null });
    expect(fetchedUrls()).toEqual([`${API_BASE_URL}/mobile/auth/logout`]);
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });

  it('keeps the session and its data in an app built without SQLCipher', async () => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    jest.mocked(openDiverDatabase).mockRejectedValue(new DatabaseNotEncryptedError());

    await expect(restoreSession(jest.fn())).resolves.toEqual({
      status: 'unavailable',
      reason: 'storage',
    });
    expect(fetchedUrls()).toEqual([]);
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it('revokes the token and purges when the stored diver id is malformed', async () => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    jest.mocked(readDiverId).mockRejectedValue(new MalformedSecureValueError('diverId'));
    answer({ 'GET me': ok(200, meResponse()), 'POST mobile/auth/logout': ok(204) });

    await expect(restoreSession(jest.fn())).resolves.toEqual({ status: 'signed-out', lock: null });
    expect(fetchedUrls()).toContain(`${API_BASE_URL}/mobile/auth/logout`);
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });

  it('keeps the data behind the sign-in when the stored token is malformed', async () => {
    jest.mocked(readToken).mockRejectedValue(new MalformedSecureValueError('token'));

    await expect(restoreSession(jest.fn())).resolves.toEqual({
      status: 'signed-out',
      lock: { unsyncedCount: 0 },
    });
    expect(callOrder(writeLock)).toBeLessThan(callOrder(clearToken));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it('blocks on « sign-out » when purging what is left fails and the token is still there', async () => {
    jest.mocked(readToken).mockRejectedValue(new MalformedSecureValueError('token'));
    jest.mocked(readDiverId).mockResolvedValue(null);
    jest.mocked(purgeLocalData).mockRejectedValue(new DatabasePurgeError());

    await expect(restoreSession(jest.fn())).resolves.toEqual({
      status: 'unavailable',
      reason: 'sign-out',
    });
  });

  it('ends signed out when a purge fails after deleting the token', async () => {
    jest.mocked(readToken).mockResolvedValueOnce(TOKEN).mockResolvedValue(null);
    jest.mocked(readDiverId).mockResolvedValue(OTHER_DIVER_ID);
    jest.mocked(purgeLocalData).mockRejectedValue(new DatabasePurgeError());
    answer({ 'GET me': ok(200, meResponse()), 'POST mobile/auth/logout': ok(204) });

    await expect(restoreSession(jest.fn())).resolves.toEqual({ status: 'signed-out', lock: null });
  });

  it.each<[string, () => Promise<string | null>]>([
    ['the token is still there', () => Promise.resolve(TOKEN)],
    ['the token cannot be read', () => Promise.reject(new SecureStoreError('read', 'token'))],
  ])('blocks on « sign-out » when a purge fails and %s', async (_case, reread) => {
    jest.mocked(readToken).mockResolvedValueOnce(TOKEN).mockImplementation(reread);
    jest.mocked(readDiverId).mockResolvedValue(OTHER_DIVER_ID);
    jest.mocked(purgeLocalData).mockRejectedValue(new DatabasePurgeError());
    answer({ 'GET me': ok(200, meResponse()), 'POST mobile/auth/logout': ok(204) });

    await expect(restoreSession(jest.fn())).resolves.toEqual({
      status: 'unavailable',
      reason: 'sign-out',
    });
  });

  it('is unavailable for a storage reason, without a request, when SecureStore fails', async () => {
    jest.mocked(readToken).mockRejectedValue(new SecureStoreError('read', 'token'));

    await expect(restoreSession(jest.fn())).resolves.toEqual({
      status: 'unavailable',
      reason: 'storage',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it('is unavailable for a storage reason, keeping everything, when opening fails otherwise', async () => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    answer({ 'GET me': ok(200, meResponse()) });
    jest.mocked(openDiverDatabase).mockRejectedValue(new Error('disk I/O error'));

    await expect(restoreSession(jest.fn())).resolves.toEqual({
      status: 'unavailable',
      reason: 'storage',
    });
    expect(fetchedUrls()).not.toContain(`${API_BASE_URL}/mobile/auth/logout`);
    expect(purgeLocalData).not.toHaveBeenCalled();
  });
});

describe('checkSession', () => {
  const check = async (onUnauthenticated = jest.fn()) => {
    const connection = await openFakeDatabase();
    const checked = await checkSession({ connection, diverId: DIVER_ID, onUnauthenticated });
    return { checked, stored: await readStoredProfile(connection, isRecord) };
  };

  beforeEach(() => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
  });

  it('refreshes the stored profile', async () => {
    answer({ 'GET me': ok(200, meResponse()) });

    const { checked, stored } = await check();

    expect(checked.status).toBe('verified');
    expect(stored).toEqual(toStoredProfile(meResponse()));
  });

  it('ends the session when the token is gone', async () => {
    jest.mocked(readToken).mockResolvedValue(null);
    const onUnauthenticated = jest.fn();

    expect((await check(onUnauthenticated)).checked).toEqual({ status: 'session-ended' });
    expect(onUnauthenticated).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('passes on the delay of a 429', async () => {
    answer({ 'GET me': ok(429, { code: 'too-many-attempts' }, { 'Retry-After': '30' }) });

    expect((await check()).checked).toEqual({ status: 'throttled', retryAfterS: 30 });
  });

  it('reports a token of another diver, storing nothing', async () => {
    const other = meResponse({ diver: { ...meResponse().diver, id: OTHER_DIVER_ID } });
    answer({ 'GET me': ok(200, other) });

    await expect(check()).resolves.toEqual({ checked: { status: 'other-diver' }, stored: null });
  });

  it('reports a 401 through onUnauthenticated', async () => {
    answer({ 'GET me': ok(401, { code: 'unauthenticated' }) });
    const onUnauthenticated = jest.fn();

    const { checked } = await check(onUnauthenticated);

    expect(checked).toEqual({ status: 'session-ended' });
    expect(onUnauthenticated).toHaveBeenCalledTimes(1);
  });

  it.each<[string, FakeRoutes]>([
    ['without a network', {}],
    ['on a 500', { 'GET me': ok(500) }],
  ])('knows nothing %s', async (_case, routes) => {
    answer(routes);

    expect((await check()).checked).toEqual({ status: 'unreachable' });
    expect(purgeLocalData).not.toHaveBeenCalled();
  });
});

describe('signOutDiver', () => {
  it('tells the API with the Bearer, then purges', async () => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    answer({ 'POST mobile/auth/logout': ok(204) });

    await signOutDiver();

    expect(fetchSpy.mock.calls[0]?.[0]).toBe(`${API_BASE_URL}/mobile/auth/logout`);
    expect(authorizationOf(fetchSpy.mock.calls[0]?.[1])).toBe(`Bearer ${TOKEN}`);
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });

  it.each<[string, FakeRoutes]>([
    ['the network fails', {}],
    ['the API answers 401', { 'POST mobile/auth/logout': ok(401, { code: 'unauthenticated' }) }],
    ['the API answers 500', { 'POST mobile/auth/logout': ok(500) }],
  ])('purges all the same when %s', async (_case, routes) => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    answer(routes);

    await signOutDiver();

    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });

  it('purges without calling the API when there is no token', async () => {
    await signOutDiver();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });

  it('purges a malformed token without calling the API', async () => {
    jest.mocked(readToken).mockRejectedValueOnce(new MalformedSecureValueError('token'));

    await signOutDiver();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });

  it('fails typed, purging nothing, when the token cannot be read', async () => {
    jest.mocked(readToken).mockRejectedValue(new SecureStoreError('read', 'token'));

    await expect(signOutDiver()).rejects.toBeInstanceOf(SignOutError);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it('is signed out when the purge fails but the token is verifiably gone', async () => {
    jest.mocked(readToken).mockResolvedValueOnce(TOKEN).mockResolvedValue(null);
    jest.mocked(purgeLocalData).mockRejectedValue(new DatabasePurgeError());
    answer({ 'POST mobile/auth/logout': ok(204) });

    await expect(signOutDiver()).resolves.toBeUndefined();
  });

  it.each<[string, () => Promise<string | null>]>([
    ['is still there', () => Promise.resolve(TOKEN)],
    ['cannot be read', () => Promise.reject(new SecureStoreError('read', 'token'))],
    ['is malformed', () => Promise.reject(new MalformedSecureValueError('token'))],
  ])(
    'fails typed, without the token, when the purge fails and the token %s',
    async (_case, reread) => {
      jest.mocked(readToken).mockResolvedValueOnce(TOKEN).mockImplementation(reread);
      jest.mocked(purgeLocalData).mockRejectedValue(new DatabasePurgeError());
      answer({ 'POST mobile/auth/logout': ok(204) });

      const error = await failureOf(signOutDiver());

      expect(error).toBeInstanceOf(SignOutError);
      for (const message of messagesOf(error)) expect(message).not.toContain(TOKEN);
    },
  );
});
