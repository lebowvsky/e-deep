import type { SyncPullResponse } from '@e-deep/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../http';
import { pullAll } from './pull';
import type { SyncApi, SyncPullRequest } from './syncApi';
import { createMemoryLocalStore } from '../testing/sync/memoryLocalStore';
import {
  T1,
  T3,
  syncBuddy,
  syncLevel,
  syncPage,
  syncSite,
  tombstone,
} from '../testing/sync/syncFixtures';

/** A `SyncApi` answering each call with the next step: a page, or an error to reject with. */
function scriptedApi(steps: ReadonlyArray<SyncPullResponse | Error>) {
  const requests: SyncPullRequest[] = [];
  const api: SyncApi = {
    pull(request) {
      requests.push(request);
      const step = steps[requests.length - 1];
      if (step === undefined) return Promise.reject(new Error('No more pages in the script.'));
      return step instanceof Error ? Promise.reject(step) : Promise.resolve(step);
    },
    push: () => Promise.reject(new Error('No push in a pull.')),
  };
  return { api, requests };
}

const RETAINED = { cursor: 'retained', lastPulledAt: T1 };

const firstPage = syncPage({
  sites: [syncSite('s1')],
  levels: [syncLevel('n1')],
  hasMore: true,
  nextCursor: 'c1',
  serverTime: '2026-12-03T09:00:00.000000Z',
});
const lastPage = syncPage({
  buddies: [syncBuddy('b1'), tombstone('b9')],
  hasMore: false,
  nextCursor: 'c2',
  serverTime: T3,
});

const httpError = (status: number, code?: string) =>
  new ApiError('http', `HTTP ${status}`, { status, code });

describe('pullAll', () => {
  it('applies every page and retains the cursor and server time of the last one', async () => {
    const store = createMemoryLocalStore();
    const { api, requests } = scriptedApi([firstPage, lastPage]);

    const outcome = await pullAll({ api, store });

    expect(outcome).toEqual({
      kind: 'completed',
      summary: { pages: 2, upserted: 2, deleted: 1, held: 0, levelsReplaced: true },
    });
    const { tables, syncState } = store.snapshot();
    expect([...tables.sites.keys()]).toEqual(['s1']);
    expect([...tables.buddies.keys()]).toEqual(['b1']);
    expect(syncState).toEqual({ cursor: 'c2', lastPulledAt: T3 });
    expect(requests.map(({ cursor }) => cursor)).toEqual([null, 'c1']);
  });

  it('starts from the cursor the store retained', async () => {
    const store = createMemoryLocalStore({ syncState: RETAINED });
    const { api, requests } = scriptedApi([lastPage]);

    await pullAll({ api, store });

    expect(requests).toEqual([{ cursor: 'retained', limit: undefined }]);
  });

  it('forwards the page size on every request', async () => {
    const { api, requests } = scriptedApi([firstPage, lastPage]);

    await pullAll({ api, store: createMemoryLocalStore(), limit: 50 });

    expect(requests.map(({ limit }) => limit)).toEqual([50, 50]);
  });

  it.each(['full-sync-required', 'client-outdated'] as const)(
    'stops on 409 %s, keeping the pages applied and the retained state',
    async (code) => {
      const store = createMemoryLocalStore({ syncState: RETAINED });
      const { api } = scriptedApi([firstPage, httpError(409, code)]);

      const outcome = await pullAll({ api, store });

      expect(outcome).toEqual({
        kind: code,
        summary: { pages: 1, upserted: 1, deleted: 0, held: 0, levelsReplaced: true },
      });
      const { tables, syncState } = store.snapshot();
      expect([...tables.sites.keys()]).toEqual(['s1']);
      expect(syncState).toEqual(RETAINED);
    },
  );

  it('reports a stop on the first page with an empty summary', async () => {
    const { api } = scriptedApi([httpError(409, 'full-sync-required')]);

    await expect(pullAll({ api, store: createMemoryLocalStore() })).resolves.toEqual({
      kind: 'full-sync-required',
      summary: { pages: 0, upserted: 0, deleted: 0, held: 0, levelsReplaced: false },
    });
  });

  it.each([
    ['401', httpError(401, 'unauthenticated')],
    ['429', new ApiError('http', 'HTTP 429', { status: 429, retryAfterS: 30 })],
    ['409 of another code', httpError(409, 'conflict')],
    ['a network failure', new ApiError('network', 'The API is unreachable.')],
    ['an invalid page', new ApiError('invalid-response', 'Invalid page.')],
  ])('throws on %s, keeping the pages applied and the retained state', async (_label, error) => {
    const store = createMemoryLocalStore({ syncState: RETAINED });
    const { api } = scriptedApi([firstPage, error]);

    await expect(pullAll({ api, store })).rejects.toBe(error);

    const { tables, syncState } = store.snapshot();
    expect([...tables.sites.keys()]).toEqual(['s1']);
    expect(syncState).toEqual(RETAINED);
  });
});
