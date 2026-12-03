import type { BuddyListItem, ConnectionView, DiverCard } from '@e-deep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { BUDDIES_QUERY_KEY } from '@/shared/buddies/api/buddiesApi';
import { useBuddies } from '@/shared/buddies/hooks/useBuddies';
import { useApiClient } from '@/shared/hooks/useApiClient';
import { NOTIFICATIONS_COUNT_QUERY_KEY } from '@/shared/notifications/queryKeys';
import { acceptInvite, fetchInvitePreview } from '../api/connectionsApi';
import { connectionsKeys } from '../api/queryKeys';
import { suggestedContact } from '../lib/contacts';
import { isNotFound, isThrottled } from '../lib/messages';
import type { InviteState } from '../types';
import { useConnections } from './useConnectionQueries';

/**
 * The mocked screens, loaded on demand (dev only: dropped from the production bundle with the
 * mocks it imports).
 */
const loadForcedState = import.meta.env.DEV
  ? async (state: string): Promise<InviteState | null> => {
      const { mockInviteStates } = await import('../mocks/connections');
      return Object.entries(mockInviteStates).find(([name]) => name === state)?.[1] ?? null;
    }
  : null;

export interface Invite {
  state: InviteState;
  /** « Confirmer la connexion ». */
  confirm: () => void;
  confirming: boolean;
  /** The confirmation failed for a reason the screen does not change for (network, 5xx). */
  confirmFailed: boolean;
}

/** The screen of a failure of the preview or of the confirmation. */
function failureState(error: unknown, retry: () => void): InviteState {
  if (isNotFound(error)) return { status: 'invalid' };
  if (isThrottled(error)) return { status: 'throttled' };
  return { status: 'error', retry };
}

function connectedState(
  diver: DiverCard,
  connection: ConnectionView,
  buddies: readonly BuddyListItem[] | undefined,
): InviteState {
  const linked = connection.linkedBuddyId !== null;
  return {
    status: 'connected',
    diver,
    suggestion: linked || !buddies ? null : suggestedContact(buddies, diver),
    linked,
    contactsReady: buddies !== undefined,
  };
}

/**
 * `/invite/:token` (D77, D78): who invites, then the confirmation. The token lives only in the key
 * of the preview and in the closure of the confirmation: both leave the cache with the page, and
 * nothing logs or stores it.
 *
 * Development only: `?state=<name of mockInviteStates>` forces a screen, without calling the API.
 */
export function useInvite(token: string): Invite {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const forcedName = loadForcedState ? searchParams.get('state') : null;
  const live = forcedName === null;

  const preview = useQuery({
    queryKey: connectionsKeys.invite(token),
    queryFn: ({ signal }) => fetchInvitePreview(client, token, { signal }),
    enabled: live,
    staleTime: Infinity,
    // Collected as soon as the page is left: the token (in the key) leaves the cache with it.
    gcTime: 0,
  });
  const accept = useMutation({
    mutationFn: () => acceptInvite(client, token),
    gcTime: 0,
    onSuccess: () =>
      Promise.all(
        [connectionsKeys.list(), NOTIFICATIONS_COUNT_QUERY_KEY, BUDDIES_QUERY_KEY].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
  const accepted = preview.data?.connection === 'accepted';
  const buddies = useBuddies({ enabled: live && accept.isSuccess });
  const connections = useConnections({ enabled: live && accepted });
  const { data: forcedState } = useQuery({
    queryKey: ['dev', 'invite-state', forcedName],
    queryFn: async (): Promise<InviteState> =>
      (forcedName !== null && (await loadForcedState?.(forcedName))) || { status: 'invalid' },
    enabled: !live,
    staleTime: Infinity,
  });

  const confirm = () => {
    if (!accept.isPending) accept.mutate();
  };
  const controls = {
    confirm,
    confirming: accept.isPending,
    confirmFailed: accept.isError && !isNotFound(accept.error) && !isThrottled(accept.error),
  };

  if (!live) return { state: forcedState ?? { status: 'loading' }, ...controls };

  const retry = () => void preview.refetch();
  if (accept.isError && !controls.confirmFailed) {
    return { state: failureState(accept.error, retry), ...controls };
  }
  if (preview.isFetching && !preview.data) return { state: { status: 'loading' }, ...controls };
  if (preview.isError) return { state: failureState(preview.error, retry), ...controls };
  if (!preview.data) return { state: { status: 'loading' }, ...controls };

  const { diver } = preview.data;
  if (accept.data) {
    return { state: connectedState(diver, accept.data, buddies.data?.buddies), ...controls };
  }
  if (accepted) {
    const connection = connections.data?.accepted.find((item) => item.diver.id === diver.id);
    return {
      state: { status: 'already', diver, since: connection?.acceptedAt ?? null },
      ...controls,
    };
  }
  return { state: { status: 'confirm', diver }, ...controls };
}
