import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@e-deep/client/http';
import { createBrowserApiClient } from '@/shared/lib/browserApiClient';
import { handleErrorOf } from '../lib/handle';
import { isNotFound, isThrottled, isTooManyPending } from '../lib/messages';
import { ELISE, LUCAS, MOCK_CONNECTIONS } from '../mocks/connections';
import {
  acceptInvite,
  blockDiver,
  fetchConnections,
  fetchInvitePreview,
  isConnectionsResponse,
  isConnectionView,
  isDiverCard,
  isInvitePreview,
  linkContact,
  requestConnection,
  searchDivers,
  updateHandle,
} from './connectionsApi';

function stubFetch(implementation: typeof fetch) {
  const fetchMock = vi.fn<typeof fetch>(implementation);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const client = createBrowserApiClient({ baseUrl: 'http://api.test/api' });

/** The URL of the `index`-th call. */
function urlOf(fetchMock: ReturnType<typeof stubFetch>, index: number): string {
  const input = fetchMock.mock.calls[index]?.[0];
  if (input instanceof URL) return input.href;
  return typeof input === 'string' ? input : (input?.url ?? '');
}
const errorOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => error,
  );
const json = (body: unknown, status: number, headers?: Record<string, string>) =>
  Promise.resolve(Response.json(body, { status, ...(headers ? { headers } : {}) }));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('guards', () => {
  it('accepts the contracts', () => {
    expect(isDiverCard(LUCAS)).toBe(true);
    expect(isConnectionsResponse(MOCK_CONNECTIONS)).toBe(true);
    expect(isInvitePreview({ diver: ELISE, connection: 'none' })).toBe(true);
  });

  it('refuses a diver without a first name', () => {
    expect(isDiverCard({ ...LUCAS, firstName: undefined })).toBe(false);
  });

  it.each([
    ['an unknown status', { ...MOCK_CONNECTIONS.received[0], status: 'refused' }],
    ['a date that is not one', { ...MOCK_CONNECTIONS.sent[0], createdAt: 'hier' }],
  ])('refuses a connection with %s', (_label, value) => {
    expect(isConnectionView(value)).toBe(false);
  });

  it('refuses an unknown connection state of an invitation', () => {
    expect(isInvitePreview({ diver: ELISE, connection: 'blocked' })).toBe(false);
  });
});

describe('requests', () => {
  it('reads the connections', async () => {
    const fetchMock = stubFetch(() => json(MOCK_CONNECTIONS, 200));

    await expect(fetchConnections(client)).resolves.toEqual(MOCK_CONNECTIONS);
    expect(fetchMock.mock.calls[0]?.[0]).toEqual('http://api.test/api/connections');
  });

  it('encodes the token of an invitation and of its confirmation', async () => {
    const fetchMock = stubFetch(() => json({ diver: LUCAS, connection: 'none' }, 200));

    await fetchInvitePreview(client, 'a/b?c');
    expect(urlOf(fetchMock, 0)).toBe('http://api.test/api/invites/a%2Fb%3Fc');

    fetchMock.mockImplementation(() => json(MOCK_CONNECTIONS.accepted[0], 200));
    await acceptInvite(client, 'tok');
    expect(urlOf(fetchMock, 1)).toBe('http://api.test/api/invites/tok/accept');
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST');
  });

  it('searches an exact pseudo in the query string', async () => {
    const fetchMock = stubFetch(() => json({ results: [] }, 200));

    await expect(searchDivers(client, 'julien_k')).resolves.toEqual({ results: [] });
    expect(urlOf(fetchMock, 0)).toBe('http://api.test/api/divers/search?handle=julien_k');
  });

  it('sends the bodies of the writes', async () => {
    const fetchMock = stubFetch(() =>
      json({ id: 'b1', firstName: 'Lucas', lastName: 'Bernard', linkedDiverId: null }, 200),
    );

    await linkContact(client, 'b1', null);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ diverId: null }),
    });

    fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
    await blockDiver(client, 'd1');
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({ diverId: 'd1' }),
    });
  });
});

describe('errors', () => {
  it('reads the neutral 404 of an invitation, without a code', async () => {
    stubFetch(() => Promise.resolve(new Response(null, { status: 404 })));

    const error = await errorOf(fetchInvitePreview(client, 'gone'));
    expect(isNotFound(error)).toBe(true);
    expect(isThrottled(error)).toBe(false);
  });

  it('reads a 429 with its Retry-After', async () => {
    stubFetch(() => json({ code: 'too-many-attempts' }, 429, { 'Retry-After': '120' }));

    const error = await errorOf(searchDivers(client, 'julien_k'));
    expect(isThrottled(error)).toBe(true);
    expect(error).toMatchObject({ retryAfterS: 120 });
  });

  it('reads the 409 of a taken pseudo and of the limit of pending requests', async () => {
    stubFetch(() => json({ code: 'handle-taken' }, 409));
    const taken = await errorOf(updateHandle(client, { handle: 'lucas_b', discoverable: false }));
    expect(handleErrorOf(taken)).toBe('taken');

    stubFetch(() => json({ code: 'too-many-pending-requests' }, 409));
    expect(isTooManyPending(await errorOf(requestConnection(client, 'd1')))).toBe(true);
  });

  it.each([
    [{ handle: ['pattern'] }, 'pattern'],
    [{ handle: ['reserved'] }, 'reserved'],
    [{ discoverable: ['requires-handle'] }, 'requires-handle'],
  ] as const)('reads the 400 validation-failed %o', async (fieldErrors, expected) => {
    stubFetch(() => json({ code: 'validation-failed', fieldErrors }, 400));

    const error = await errorOf(updateHandle(client, { handle: 'x', discoverable: true }));
    expect(handleErrorOf(error)).toBe(expected);
  });

  it('reads a network failure', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));

    const error = await errorOf(fetchConnections(client));
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: 'network' });
    expect(handleErrorOf(error)).toBeNull();
  });
});
