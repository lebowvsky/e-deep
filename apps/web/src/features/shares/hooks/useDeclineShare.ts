import type { ShareListResponse } from '@e-deep/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '@/shared/hooks/useApiClient';
import { NOTIFICATIONS_COUNT_QUERY_KEY } from '@/shared/notifications/queryKeys';
import { declineShare } from '../api/sharesApi';
import { sharesKeys } from '../api/queryKeys';
import { isShareUnavailable } from '../lib/messages';

/**
 * « Ignorer » a proposal: the card leaves at once (the focus can move), then the list and the bell
 * are read again. A `409 share-unavailable` (accepted meanwhile) refreshes them too.
 */
export function useDeclineShare() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: sharesKeys.list() }),
      queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_COUNT_QUERY_KEY }),
    ]);
  return useMutation({
    mutationFn: (id: string) => declineShare(client, id),
    onSuccess: (_, id) => {
      queryClient.setQueryData<ShareListResponse>(sharesKeys.list(), (list) =>
        list ? { shares: list.shares.filter((share) => share.id !== id) } : list,
      );
      // Its form must not open again from the cache (history, another link).
      queryClient.removeQueries({ queryKey: sharesKeys.detail(id) });
      return refresh();
    },
    onError: (error) => (isShareUnavailable(error) ? refresh() : undefined),
  });
}
