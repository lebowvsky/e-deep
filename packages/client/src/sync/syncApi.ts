import type {
  SyncProtocolVersion,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
} from '@e-deep/shared';
import type { ApiClient } from '../http';
import { isSyncPullResponse } from './syncPullContract';
import { isSyncPushResponse } from './syncPushContract';

/** The protocol this client speaks: `v` of a pull, `protocolVersion` of a push (D-44). */
export const SYNC_PROTOCOL_VERSION: SyncProtocolVersion = 1;

export interface SyncPullRequest {
  /** `null`: a pull from the start (first connection, full sync). */
  cursor: string | null;
  /** Rows per page, 1 to 1000; the server's default (500) when left out. */
  limit?: number | undefined;
}

/** The transport of the sync, as the protocol needs it. */
export interface SyncApi {
  pull(request: SyncPullRequest): Promise<SyncPullResponse>;
  /** One batch of the outbox; the answer has one result per change, in the same order. */
  push(request: SyncPushRequest): Promise<SyncPushResponse>;
}

/** `sync/pull?v=1&cursor=…&limit=…`: no `cursor` without one (an empty cursor is a 400). */
function syncPullPath({ cursor, limit }: SyncPullRequest): string {
  const parameters = [`v=${SYNC_PROTOCOL_VERSION}`];
  if (cursor !== null) parameters.push(`cursor=${encodeURIComponent(cursor)}`);
  if (limit !== undefined) parameters.push(`limit=${limit}`);
  return `sync/pull?${parameters.join('&')}`;
}

/**
 * The sync over the API client (a Bearer one: `/api/sync/*` is mobile only). Its errors are the
 * client's `ApiError`s; a page that breaks the contract is an `invalid-response`.
 */
export function createHttpSyncApi(client: ApiClient): SyncApi {
  return {
    pull: (request) => client.get(syncPullPath(request), isSyncPullResponse),
    push: (request) => client.post('sync/push', request, isSyncPushResponse),
  };
}
