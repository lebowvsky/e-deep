import { describe, expect, it } from 'vitest';
import {
  ApiError,
  createApiClient,
  type AbortControllerLike,
  type AbortSignalLike,
  type ApiClient,
  type FetchResponse,
} from '../http';
import { createHttpSyncApi, SYNC_PROTOCOL_VERSION } from './syncApi';
import { answerWith, createFakeApiClient } from '../testing';
import { syncPage, syncSite } from '../testing/sync/syncFixtures';

/** A fake client answering every GET with `body`, through the guard it is given. */
function clientAnswering(body: unknown) {
  const paths: string[] = [];
  const client: ApiClient = createFakeApiClient({
    get: (path, guard) => {
      paths.push(path);
      return answerWith(body, guard);
    },
  });
  return { client, paths };
}

function createFakeAbortController(): AbortControllerLike<AbortSignalLike> {
  const signal: AbortSignalLike = {
    aborted: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  return { signal, abort: () => undefined };
}

describe('createHttpSyncApi', () => {
  it('speaks version 1 of the protocol', () => {
    expect(SYNC_PROTOCOL_VERSION).toBe(1);
  });

  it('pulls from the start without a cursor parameter', async () => {
    const page = syncPage({ sites: [syncSite('s1')] });
    const { client, paths } = clientAnswering(page);

    await expect(createHttpSyncApi(client).pull({ cursor: null })).resolves.toEqual(page);

    expect(paths).toEqual(['sync/pull?v=1']);
  });

  it('sends the cursor URL-encoded and the page size when given', async () => {
    const { client, paths } = clientAnswering(syncPage());
    const api = createHttpSyncApi(client);

    await api.pull({ cursor: 'ab+/c=d&e', limit: 200 });
    await api.pull({ cursor: 'eyJw', limit: undefined });

    expect(paths).toEqual([
      'sync/pull?v=1&cursor=ab%2B%2Fc%3Dd%26e&limit=200',
      'sync/pull?v=1&cursor=eyJw',
    ]);
  });

  it('refuses a page that breaks the contract as an invalid response', async () => {
    const response: FetchResponse = {
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: () => Promise.resolve({ ...syncPage(), hasMore: 'no' }),
    };
    const client = createApiClient({
      baseUrl: 'http://api.test/api',
      auth: { kind: 'bearer', token: 'token' },
      fetch: () => Promise.resolve(response),
      createAbortController: createFakeAbortController,
    });

    const pulled = createHttpSyncApi(client).pull({ cursor: null });

    await expect(pulled).rejects.toBeInstanceOf(ApiError);
    await expect(pulled).rejects.toMatchObject({ kind: 'invalid-response' });
  });
});
