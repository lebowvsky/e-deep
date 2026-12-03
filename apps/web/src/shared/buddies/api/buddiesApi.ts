// `GET /api/buddies` (D83): the diver's live contacts, with the connection each one is linked to
// and the dives together. Shared by the connections (« Contact : … », the link chooser, the
// invitation) and the dive form (badge « E-Deep » of the dive team).
import type { BuddyListItem, BuddyListResponse } from '@e-deep/shared';
import { queryOptions } from '@tanstack/react-query';
import type { ApiClient, RequestOptions } from '@/shared/lib/apiClient';
import { isArrayOf, isNullable, isNumber, isRecord, isString } from '@/shared/lib/guards';

export function isBuddyListItem(value: unknown): value is BuddyListItem {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.firstName) &&
    isString(value.lastName) &&
    isNullable(isString)(value.linkedDiverId) &&
    isNumber(value.diveCount)
  );
}

export function isBuddyListResponse(value: unknown): value is BuddyListResponse {
  return isRecord(value) && isArrayOf(isBuddyListItem)(value.buddies);
}

export function fetchBuddies(
  client: ApiClient,
  options?: RequestOptions,
): Promise<BuddyListResponse> {
  return client.get('buddies', isBuddyListResponse, options);
}

/** Invalidated after a link, an unlink, a contact created from a connection, a removal, a block. */
export const BUDDIES_QUERY_KEY = ['buddies'] as const;

export const buddiesQueryOptions = (client: ApiClient) =>
  queryOptions({
    queryKey: BUDDIES_QUERY_KEY,
    queryFn: ({ signal }) => fetchBuddies(client, { signal }),
  });
