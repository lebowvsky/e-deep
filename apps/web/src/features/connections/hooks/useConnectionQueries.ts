import { useQuery } from '@tanstack/react-query';
import { useApiClient } from '@/shared/hooks/useApiClient';
import { fetchBlocks, fetchConnections, fetchInviteCode } from '../api/connectionsApi';
import { connectionsKeys } from '../api/queryKeys';

interface QueryOptions {
  /** `false` while a dev `?state=` shows mocks instead. */
  enabled?: boolean;
}

/** `GET /api/connections`: accepted, received, sent. */
export function useConnections({ enabled = true }: QueryOptions = {}) {
  const client = useApiClient();
  return useQuery({
    queryKey: connectionsKeys.list(),
    queryFn: ({ signal }) => fetchConnections(client, { signal }),
    enabled,
  });
}

/** `GET /api/blocks`. */
export function useBlocks({ enabled = true }: QueryOptions = {}) {
  const client = useApiClient();
  return useQuery({
    queryKey: connectionsKeys.blocks(),
    queryFn: ({ signal }) => fetchBlocks(client, { signal }),
    enabled,
  });
}

/** `GET /api/me/invite-code`: the link of my QR, created at the first call. */
export function useInviteCode({ enabled = true }: QueryOptions = {}) {
  const client = useApiClient();
  return useQuery({
    queryKey: connectionsKeys.inviteCode(),
    queryFn: ({ signal }) => fetchInviteCode(client, { signal }),
    // The link only changes when the diver rotates it, here.
    staleTime: Infinity,
    enabled,
  });
}
