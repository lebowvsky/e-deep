import type { BuddyListItem } from '@e-deep/shared';
import { useQuery } from '@tanstack/react-query';
import { useApiClient } from '@/shared/hooks/useApiClient';
import { buddiesQueryOptions } from '../api/buddiesApi';

export interface UseBuddiesOptions {
  /** `false` while a dev `?state=` shows mocks instead. Default `true`. */
  enabled?: boolean;
  /** Read again on mount even when cached: a decision is taken on them (`isFetchedAfterMount`). */
  fresh?: boolean;
}

/** The diver's contacts (`GET /api/buddies`), as TanStack Query gives them. */
export function useBuddies({ enabled = true, fresh = false }: UseBuddiesOptions = {}) {
  const client = useApiClient();
  return useQuery({
    ...buddiesQueryOptions(client),
    enabled,
    ...(fresh ? { refetchOnMount: 'always' as const } : {}),
  });
}

const NONE: readonly string[] = [];
const linkedIdsOf = ({ buddies }: { buddies: BuddyListItem[] }): readonly string[] =>
  buddies.flatMap(({ id, linkedDiverId }) => (linkedDiverId === null ? [] : [id]));

/**
 * Ids of the contacts linked to a connection (they receive a proposal of the dives they are in).
 * Empty while the list loads or when it fails: the badge is a hint, it never blocks a form.
 */
export function useLinkedBuddyIds(): readonly string[] {
  const client = useApiClient();
  const { data } = useQuery({ ...buddiesQueryOptions(client), select: linkedIdsOf });
  return data ?? NONE;
}
