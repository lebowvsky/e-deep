import { DatabaseNotEncryptedError, openDiverDatabase } from '@/shared/lib/db/database';
import { purgeLocalData, switchDiver } from '@/shared/lib/db/purge';
import { readDiverId, readToken, writeToken } from '@/shared/lib/secureStore/secureStore';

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
import { restoreSession, signInDiver, signOutDiver } from './sessionService';

jest.mock('@/shared/config/variant', () => ({ appVariant: () => 'production' }));
jest.mock('@/shared/lib/secureStore/secureStore', () => {
  const actual: typeof import('@/shared/lib/secureStore/secureStore') = jest.requireActual(
    '@/shared/lib/secureStore/secureStore',
  );
  return {
    MalformedSecureValueError: actual.MalformedSecureValueError,
    readToken: jest.fn(),
    writeToken: jest.fn(),
    readDiverId: jest.fn(),
  };
});
jest.mock('@/shared/lib/db/database', () => {
  const actual: typeof import('@/shared/lib/db/database') = jest.requireActual(
    '@/shared/lib/db/database',
  );
  return {
    DatabaseNotEncryptedError: actual.DatabaseNotEncryptedError,
    openDiverDatabase: jest.fn(),
  };
});
jest.mock('@/shared/lib/db/purge', () => ({ purgeLocalData: jest.fn(), switchDiver: jest.fn() }));
jest.mock('../../../../modules/device-privacy');

let fetchSpy: jest.SpiedFunction<typeof fetch>;

function answer(routes: FakeRoutes): void {
  fetchSpy.mockImplementation(fakeFetch(routes));
}
const ok = (status: number, body?: unknown, headers?: Record<string, string>) => () =>
  Promise.resolve(jsonResponse(status, body, headers));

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
  jest.mocked(switchDiver).mockResolvedValue(undefined);
  jest.mocked(purgeLocalData).mockResolvedValue(undefined);
  // Resolves `undefined`: the session never reads the database object.
  jest.mocked(openDiverDatabase).mockReset();
});

afterEach(() => {
  fetchSpy.mockRestore();
  restoreApiBaseUrl();
});

describe('signInDiver', () => {
  it('stores the diver id, opens the database, then writes the token', async () => {
    answer({ 'POST mobile/auth/login': ok(200, loginResponse()) });

    const me = await signInDiver(EMAIL, PASSWORD);

    expect(me.diver.firstName).toBe('Léa');
    expect(switchDiver).toHaveBeenCalledWith(DIVER_ID);
    expect(openDiverDatabase).toHaveBeenCalledWith(DIVER_ID);
    expect(writeToken).toHaveBeenCalledWith(TOKEN);
    expect(callOrder(switchDiver)).toBeLessThan(callOrder(openDiverDatabase));
    expect(callOrder(openDiverDatabase)).toBeLessThan(callOrder(writeToken));
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it('sends the credentials as JSON, without Authorization', async () => {
    answer({ 'POST mobile/auth/login': ok(200, loginResponse()) });

    await signInDiver(EMAIL, PASSWORD);

    const init = fetchSpy.mock.calls[0]?.[1];
    expect(init?.body).toBe(JSON.stringify({ email: EMAIL, password: PASSWORD }));
    expect(authorizationOf(init)).toBeUndefined();
  });

  it('purges and writes no token when the database is not encrypted', async () => {
    answer({ 'POST mobile/auth/login': ok(200, loginResponse()) });
    jest.mocked(openDiverDatabase).mockRejectedValue(new DatabaseNotEncryptedError());

    await expect(signInDiver(EMAIL, PASSWORD)).rejects.toBeInstanceOf(DatabaseNotEncryptedError);
    expect(writeToken).not.toHaveBeenCalled();
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });

  it('revokes the new session on the API when a step after the sign-in fails', async () => {
    answer({
      'POST mobile/auth/login': ok(200, loginResponse()),
      'POST mobile/auth/logout': ok(204),
    });
    jest.mocked(openDiverDatabase).mockRejectedValue(new DatabaseNotEncryptedError());

    await expect(signInDiver(EMAIL, PASSWORD)).rejects.toBeInstanceOf(DatabaseNotEncryptedError);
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

    await expect(signInDiver(EMAIL, PASSWORD)).rejects.toBeInstanceOf(DatabaseNotEncryptedError);
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });

  it('stores nothing when the answer is off contract', async () => {
    answer({ 'POST mobile/auth/login': ok(200, { ...loginResponse(), token: 'not-a-token' }) });

    await expect(signInDiver(EMAIL, PASSWORD)).rejects.toMatchObject({ kind: 'invalid-response' });
    expect(switchDiver).not.toHaveBeenCalled();
    expect(openDiverDatabase).not.toHaveBeenCalled();
    expect(writeToken).not.toHaveBeenCalled();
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

    const messages = messagesOf(await failureOf(signInDiver(EMAIL, PASSWORD)));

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

    const messages = messagesOf(await failureOf(signInDiver(EMAIL, PASSWORD)));

    for (const message of messages) expect(message).not.toContain(TOKEN);
  });
});

describe('restoreSession', () => {
  it('is signed out without a token, with no request', async () => {
    await expect(restoreSession(jest.fn())).resolves.toEqual({ status: 'signed-out' });
    expect(fetchSpy).not.toHaveBeenCalled();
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

    await expect(restoreSession(jest.fn())).resolves.toEqual({ status: 'unavailable' });
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it('purges when the token is not the stored diver’s', async () => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    jest.mocked(readDiverId).mockResolvedValue(OTHER_DIVER_ID);
    answer({ 'GET me': ok(200, meResponse()) });

    await expect(restoreSession(jest.fn())).resolves.toEqual({ status: 'signed-out' });
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
    expect(openDiverDatabase).not.toHaveBeenCalled();
  });

  it('purges when the database is not encrypted', async () => {
    jest.mocked(readToken).mockResolvedValue(TOKEN);
    answer({ 'GET me': ok(200, meResponse()) });
    jest.mocked(openDiverDatabase).mockRejectedValue(new DatabaseNotEncryptedError());

    await expect(restoreSession(jest.fn())).resolves.toEqual({ status: 'signed-out' });
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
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
});
