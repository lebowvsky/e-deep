import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { useBuddies } from '@/shared/buddies/hooks/useBuddies';
import { useMe } from '@/shared/session/hooks/useMe';
import type { BuddiesData, BuddiesPageState, Loadable } from '../types';
import { useBlocks, useConnections, useInviteCode } from './useConnectionQueries';

const FORCED_STATES = ['loading', 'empty', 'ready'] as const;
type ForcedState = (typeof FORCED_STATES)[number];

function parseForcedState(value: string | null): ForcedState | null {
  return FORCED_STATES.find((state) => state === value) ?? null;
}

/**
 * The mocked page, loaded on demand. `import.meta.env.DEV` is false in production: the loader and
 * the mocks it imports are dropped from the bundle.
 */
const loadForcedState = import.meta.env.DEV
  ? async (state: Exclude<ForcedState, 'loading'>): Promise<BuddiesData> =>
      (await import('../mocks/connections')).mockBuddiesStates[state]
  : null;

/**
 * `/buddies`: the connections and the blocks (the page waits for both), the contacts and the QR
 * link (their cards wait on their own), the pseudo of `/me`.
 *
 * Development only: `?state=loading|empty|ready` forces a mocked page, without calling the API.
 */
export function useBuddiesPage(): BuddiesPageState {
  const [searchParams] = useSearchParams();
  const forced = loadForcedState ? parseForcedState(searchParams.get('state')) : null;
  const live = forced === null;
  const { diver } = useMe();
  const connections = useConnections({ enabled: live });
  const blocks = useBlocks({ enabled: live });
  const buddies = useBuddies({ enabled: live });
  const inviteCode = useInviteCode({ enabled: live });
  const { data: forcedData } = useQuery({
    queryKey: ['dev', 'buddies-state', forced],
    queryFn: () =>
      forced === null || forced === 'loading' || loadForcedState === null
        ? Promise.reject(new Error('No forced buddies state.'))
        : loadForcedState(forced),
    enabled: forced !== null && forced !== 'loading',
    staleTime: Infinity,
  });

  if (forced) return forcedData ? { status: 'ready', ...forcedData } : { status: 'loading' };

  if (connections.data && blocks.data) {
    const invite: Loadable<string> = inviteCode.data
      ? { status: 'ready', value: inviteCode.data.url }
      : inviteCode.isError && !inviteCode.isFetching
        ? { status: 'error', retry: () => void inviteCode.refetch() }
        : { status: 'loading' };
    return {
      status: 'ready',
      connections: connections.data,
      blocked: blocks.data.blocked,
      buddies: buddies.data?.buddies ?? [],
      contactsState: buddies.data
        ? { status: 'ready' }
        : buddies.isError && !buddies.isFetching
          ? { status: 'error', retry: () => void buddies.refetch() }
          : { status: 'loading' },
      invite,
      profile: { handle: diver.handle, discoverable: diver.discoverable },
    };
  }
  // A retry keeps the error flag until it settles: show the loading state meanwhile.
  const failed = [connections, blocks].filter((query) => query.isError);
  if (failed.length > 0 && !connections.isFetching && !blocks.isFetching) {
    return { status: 'error', retry: () => failed.forEach((query) => void query.refetch()) };
  }
  return { status: 'loading' };
}
