import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { useNotificationsCount } from '@/shared/notifications/hooks/useNotificationsCount';
import { useSiteList } from '@/shared/sites/hooks/useSiteList';
import type { NotificationsData, NotificationsPageState } from '../types';
import { useShares } from './useShares';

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
  ? async (state: Exclude<ForcedState, 'loading'>): Promise<NotificationsData> =>
      (await import('../mocks/shares')).mockNotificationsStates[state]
  : null;

/**
 * `/notifications`: the proposals (the page waits for them), the bell's count (the banner of the
 * connection requests and the sum of the overline) and the diver's sites (« Nouveau site pour
 * toi »: their names and positions only, without the dive log), which do not hold the page.
 *
 * Development only: `?state=loading|empty|ready` forces a mocked page, without calling the API.
 */
export function useNotificationsPage(): NotificationsPageState {
  const [searchParams] = useSearchParams();
  const forced = loadForcedState ? parseForcedState(searchParams.get('state')) : null;
  const live = forced === null;
  const shares = useShares({ enabled: live });
  const count = useNotificationsCount();
  const sites = useSiteList({ enabled: live });
  const { data: forcedData } = useQuery({
    queryKey: ['dev', 'notifications-state', forced],
    queryFn: () =>
      forced === null || forced === 'loading' || loadForcedState === null
        ? Promise.reject(new Error('No forced notifications state.'))
        : loadForcedState(forced),
    enabled: forced !== null && forced !== 'loading',
    staleTime: Infinity,
  });

  if (forced) return forcedData ? { status: 'ready', ...forcedData } : { status: 'loading' };

  if (shares.data) {
    return {
      status: 'ready',
      shares: shares.data.shares,
      connectionRequests: count?.connectionRequests ?? 0,
      // The cards listed plus the requests: the overline never disagrees with the list below it.
      pendingTotal: shares.data.shares.length + (count?.connectionRequests ?? 0),
      sites: sites.data ?? null,
    };
  }
  // A retry keeps the error flag until it settles: show the loading state meanwhile.
  if (shares.isError && !shares.isFetching) {
    return { status: 'error', retry: () => void shares.refetch() };
  }
  return { status: 'loading' };
}
