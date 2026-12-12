import type { MeResponse } from '@e-deep/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { BUDDIES_QUERY_KEY } from '@/shared/buddies/api/buddiesApi';
import { DIVE_LOG_QUERY_KEY } from '@/shared/diveLog/diveLogApi';
import type { ApiClient } from '@e-deep/client/http';
import { ApiClientContext } from '@/shared/lib/apiClientContext';
import { NOTIFICATIONS_COUNT_QUERY_KEY } from '@/shared/notifications/queryKeys';
import { sessionKeys } from '@/shared/session/api/meApi';
import { ME_FIXTURE } from '@/shared/session/mocks/me';
import { createFakeApiClient } from '@e-deep/client/testing';
import { createTestQueryClient } from '@/test/queryClient';
import { connectionsKeys } from '../api/queryKeys';
import { MOCK_BLOCKED, MOCK_BUDDIES, MOCK_CONNECTIONS } from '../mocks/connections';
import {
  useAcceptRequest,
  useBlockDiver,
  useLinkContact,
  useRemoveConnection,
  useSaveHandle,
} from './useConnectionActions';

const CONTACT = { id: 'b-em', firstName: 'Elise', lastName: 'Marchand', linkedDiverId: 'd-em' };

function setup(client: ApiClient) {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(connectionsKeys.list(), MOCK_CONNECTIONS);
  queryClient.setQueryData(connectionsKeys.blocks(), { blocked: MOCK_BLOCKED });
  queryClient.setQueryData(NOTIFICATIONS_COUNT_QUERY_KEY, { proposals: 0, connectionRequests: 1 });
  queryClient.setQueryData(BUDDIES_QUERY_KEY, { buddies: MOCK_BUDDIES });
  queryClient.setQueryData(DIVE_LOG_QUERY_KEY, { dives: [] });
  queryClient.setQueryData(sessionKeys.me(), ME_FIXTURE);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiClientContext value={client}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ApiClientContext>
  );
  const isStale = (queryKey: readonly unknown[]) =>
    queryClient.getQueryState(queryKey)?.isInvalidated ?? false;
  return { queryClient, wrapper, isStale };
}

const noContent = () => Promise.resolve();

describe('useConnectionActions', () => {
  it('refreshes the lists and the bell after a request accepted', async () => {
    const post = vi.fn().mockResolvedValue(MOCK_CONNECTIONS.received[0]);
    const { wrapper, isStale } = setup(createFakeApiClient({ post }));
    const { result } = renderHook(() => useAcceptRequest(), { wrapper });

    await act(() => result.current.mutateAsync('d-rp'));

    expect(post).toHaveBeenCalledWith('connections/d-rp/accept', undefined, expect.any(Function));
    expect(isStale(connectionsKeys.list())).toBe(true);
    expect(isStale(NOTIFICATIONS_COUNT_QUERY_KEY)).toBe(true);
    expect(isStale(BUDDIES_QUERY_KEY)).toBe(false);
  });

  it('drops the diver at once after a removal, then refreshes the lists and the contacts', async () => {
    const remove = vi.fn(noContent);
    const { queryClient, wrapper, isStale } = setup(createFakeApiClient({ delete: remove }));
    const { result } = renderHook(() => useRemoveConnection(), { wrapper });

    await act(() => result.current.mutateAsync('d-lb'));

    expect(remove).toHaveBeenCalledWith('connections/d-lb');
    const lists = queryClient.getQueryData<typeof MOCK_CONNECTIONS>(connectionsKeys.list());
    expect(lists?.accepted.map(({ diver }) => diver.id)).toEqual(['d-tn', 'd-em']);
    for (const key of [
      connectionsKeys.list(),
      NOTIFICATIONS_COUNT_QUERY_KEY,
      BUDDIES_QUERY_KEY,
      DIVE_LOG_QUERY_KEY,
    ]) {
      expect(isStale(key)).toBe(true);
    }
    expect(isStale(connectionsKeys.blocks())).toBe(false);
  });

  it('refreshes the blocks too after a block', async () => {
    const postNoContent = vi.fn(noContent);
    const { wrapper, isStale } = setup(createFakeApiClient({ postNoContent }));
    const { result } = renderHook(() => useBlockDiver(), { wrapper });

    await act(() => result.current.mutateAsync('d-em'));

    expect(postNoContent).toHaveBeenCalledWith('blocks', { diverId: 'd-em' });
    expect(isStale(connectionsKeys.blocks())).toBe(true);
    expect(isStale(NOTIFICATIONS_COUNT_QUERY_KEY)).toBe(true);
    expect(isStale(DIVE_LOG_QUERY_KEY)).toBe(true);
  });

  it('refreshes the contacts and the dive log after a link, not the bell', async () => {
    const put = vi.fn().mockResolvedValue(CONTACT);
    const { wrapper, isStale } = setup(createFakeApiClient({ put }));
    const { result } = renderHook(() => useLinkContact(), { wrapper });

    await act(() => result.current.mutateAsync({ buddyId: 'b-em', diverId: 'd-em' }));

    expect(put).toHaveBeenCalledWith(
      'buddies/b-em/link',
      { diverId: 'd-em' },
      expect.any(Function),
    );
    expect(isStale(BUDDIES_QUERY_KEY)).toBe(true);
    expect(isStale(DIVE_LOG_QUERY_KEY)).toBe(true);
    expect(isStale(connectionsKeys.list())).toBe(true);
    expect(isStale(NOTIFICATIONS_COUNT_QUERY_KEY)).toBe(false);
  });

  it('unlinks the previous contact before linking another one (one contact per connection)', async () => {
    const put = vi.fn().mockResolvedValue(CONTACT);
    const { wrapper } = setup(createFakeApiClient({ put }));
    const { result } = renderHook(() => useLinkContact(), { wrapper });

    await act(() =>
      result.current.mutateAsync({ buddyId: 'b-new', diverId: 'd-em', previousBuddyId: 'b-em' }),
    );

    expect(put.mock.calls.map(([path, body]: unknown[]) => [path, body])).toEqual([
      ['buddies/b-em/link', { diverId: null }],
      ['buddies/b-new/link', { diverId: 'd-em' }],
    ]);
  });

  it('gives the previous contact back when the new link fails', async () => {
    const put = vi
      .fn()
      .mockResolvedValueOnce({ ...CONTACT, linkedDiverId: null })
      .mockRejectedValueOnce(new Error('refused'))
      .mockResolvedValueOnce(CONTACT);
    const { wrapper } = setup(createFakeApiClient({ put }));
    const { result } = renderHook(() => useLinkContact(), { wrapper });

    await expect(
      act(() =>
        result.current.mutateAsync({ buddyId: 'b-new', diverId: 'd-em', previousBuddyId: 'b-em' }),
      ),
    ).rejects.toThrow('refused');
    expect(put.mock.calls.at(-1)?.slice(0, 2)).toEqual(['buddies/b-em/link', { diverId: 'd-em' }]);
  });

  it('writes the stored pseudo into /me', async () => {
    const put = vi.fn().mockResolvedValue({ handle: 'marine_rsu', discoverable: true });
    const { queryClient, wrapper } = setup(createFakeApiClient({ put }));
    const { result } = renderHook(() => useSaveHandle(), { wrapper });

    await act(() => result.current.mutateAsync({ handle: 'marine_rsu', discoverable: true }));

    expect(queryClient.getQueryData<MeResponse>(sessionKeys.me())?.diver).toMatchObject({
      handle: 'marine_rsu',
      discoverable: true,
    });
  });
});
