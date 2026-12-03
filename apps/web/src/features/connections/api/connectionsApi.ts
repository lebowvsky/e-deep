// Connections between divers (docs/plans/buddy-connections.md, D77, D78): the pseudo, the QR
// code, the invitations, the requests, the blocks and the link of a contact to a connection. Every
// answer is checked at the boundary (`invalid-response` otherwise).
import type {
  BlockedDiver,
  BlockListResponse,
  ConnectionsResponse,
  ConnectionState,
  ConnectionStatus,
  ConnectionView,
  ContactResponse,
  DiverCard,
  DiverSearchResponse,
  DiverSearchResult,
  HandleResponse,
  HandleUpdateRequest,
  InviteCodeResponse,
  InvitePreview,
  LinkedContactRequest,
} from '@e-deep/shared';
import type { ApiClient, RequestOptions } from '@/shared/lib/apiClient';
import {
  isArrayOf,
  isBoolean,
  isDateString,
  isNullable,
  isOneOf,
  isRecord,
  isString,
} from '@/shared/lib/guards';

// ── Guards ─────────────────────────────────────────────────────────────────────────────────────

const CONNECTION_STATES = [
  'none',
  'sent',
  'received',
  'accepted',
] as const satisfies readonly ConnectionState[];
const CONNECTION_STATUSES = ['pending', 'accepted'] as const satisfies readonly ConnectionStatus[];

const isNullableString = isNullable(isString);

export function isDiverCard(value: unknown): value is DiverCard {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.firstName) &&
    isNullableString(value.lastName) &&
    isNullableString(value.avatarUrl)
  );
}

export function isConnectionView(value: unknown): value is ConnectionView {
  return (
    isRecord(value) &&
    isDiverCard(value.diver) &&
    isOneOf(value.status, CONNECTION_STATUSES) &&
    isBoolean(value.requestedByMe) &&
    isDateString(value.createdAt) &&
    isNullable(isDateString)(value.acceptedAt) &&
    isNullableString(value.linkedBuddyId)
  );
}

export function isConnectionsResponse(value: unknown): value is ConnectionsResponse {
  const isList = isArrayOf(isConnectionView);
  return isRecord(value) && isList(value.accepted) && isList(value.received) && isList(value.sent);
}

function isBlockedDiver(value: unknown): value is BlockedDiver {
  return isRecord(value) && isDiverCard(value.diver) && isDateString(value.blockedAt);
}

export function isBlockListResponse(value: unknown): value is BlockListResponse {
  return isRecord(value) && isArrayOf(isBlockedDiver)(value.blocked);
}

export function isInviteCodeResponse(value: unknown): value is InviteCodeResponse {
  return isRecord(value) && isString(value.url);
}

export function isHandleResponse(value: unknown): value is HandleResponse {
  return isRecord(value) && isNullableString(value.handle) && isBoolean(value.discoverable);
}

export function isInvitePreview(value: unknown): value is InvitePreview {
  return (
    isRecord(value) && isDiverCard(value.diver) && isOneOf(value.connection, CONNECTION_STATES)
  );
}

function isDiverSearchResult(value: unknown): value is DiverSearchResult {
  return (
    isRecord(value) && isDiverCard(value.diver) && isOneOf(value.connection, CONNECTION_STATES)
  );
}

export function isDiverSearchResponse(value: unknown): value is DiverSearchResponse {
  return isRecord(value) && isArrayOf(isDiverSearchResult)(value.results);
}

export function isContactResponse(value: unknown): value is ContactResponse {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.firstName) &&
    isString(value.lastName) &&
    isNullableString(value.linkedDiverId)
  );
}

// ── Requests ───────────────────────────────────────────────────────────────────────────────────

const segment = encodeURIComponent;

/** `GET /api/me/invite-code`: the link of my QR (created at the first call). */
export function fetchInviteCode(
  client: ApiClient,
  options?: RequestOptions,
): Promise<InviteCodeResponse> {
  return client.get('me/invite-code', isInviteCodeResponse, options);
}

/** `POST /api/me/invite-code/rotate`: a new link; the old QR stops working at once. */
export function rotateInviteCode(client: ApiClient): Promise<InviteCodeResponse> {
  return client.post('me/invite-code/rotate', undefined, isInviteCodeResponse);
}

/**
 * `PUT /api/me/handle`: `409 handle-taken`, `400 validation-failed` with `handle: pattern |
 * reserved` or `discoverable: requires-handle`.
 */
export function updateHandle(
  client: ApiClient,
  request: HandleUpdateRequest,
): Promise<HandleResponse> {
  return client.put('me/handle', request, isHandleResponse);
}

/**
 * `GET /api/invites/:token`: who invites me. One neutral `404` (unknown, rotated, mine, blocked),
 * `429 too-many-attempts` with `Retry-After`.
 */
export function fetchInvitePreview(
  client: ApiClient,
  token: string,
  options?: RequestOptions,
): Promise<InvitePreview> {
  return client.get(`invites/${segment(token)}`, isInvitePreview, options);
}

/** `POST /api/invites/:token/accept`: the connection, accepted. Same errors as the preview. */
export function acceptInvite(client: ApiClient, token: string): Promise<ConnectionView> {
  return client.post(`invites/${segment(token)}/accept`, undefined, isConnectionView);
}

/**
 * `GET /api/divers/search?handle=`: 0 or 1 result. `400` for a malformed pseudo, `429` like the
 * invitations (same bucket).
 */
export function searchDivers(
  client: ApiClient,
  handle: string,
  options?: RequestOptions,
): Promise<DiverSearchResponse> {
  return client.get(
    `divers/search?${new URLSearchParams({ handle }).toString()}`,
    isDiverSearchResponse,
    options,
  );
}

/** `GET /api/connections`: accepted, received and sent, newest first. */
export function fetchConnections(
  client: ApiClient,
  options?: RequestOptions,
): Promise<ConnectionsResponse> {
  return client.get('connections', isConnectionsResponse, options);
}

/** `POST /api/connections/requests`: `404` neutral, `409 too-many-pending-requests` (20). */
export function requestConnection(client: ApiClient, diverId: string): Promise<ConnectionView> {
  return client.post('connections/requests', { diverId }, isConnectionView);
}

/** `POST /api/connections/:diverId/accept`: a request received, accepted. */
export function acceptConnection(client: ApiClient, diverId: string): Promise<ConnectionView> {
  return client.post(`connections/${segment(diverId)}/accept`, undefined, isConnectionView);
}

/** `DELETE /api/connections/:diverId`: refuse, cancel or remove (idempotent). */
export function deleteConnection(client: ApiClient, diverId: string): Promise<void> {
  return client.delete(`connections/${segment(diverId)}`);
}

/** `POST /api/connections/:diverId/contact`: a contact created from the connection, linked. */
export function createLinkedContact(
  client: ApiClient,
  diverId: string,
  request: LinkedContactRequest,
): Promise<ContactResponse> {
  return client.post(`connections/${segment(diverId)}/contact`, request, isContactResponse);
}

/**
 * `PUT /api/buddies/:id/link`: links a contact to a connected diver, or unlinks it (`null`).
 * `422 invalid-reference`, `409 buddy-link-conflict`.
 */
export function linkContact(
  client: ApiClient,
  buddyId: string,
  diverId: string | null,
): Promise<ContactResponse> {
  return client.put(`buddies/${segment(buddyId)}/link`, { diverId }, isContactResponse);
}

/** `GET /api/blocks`: newest first. */
export function fetchBlocks(
  client: ApiClient,
  options?: RequestOptions,
): Promise<BlockListResponse> {
  return client.get('blocks', isBlockListResponse, options);
}

/** `POST /api/blocks`: the connection removed, the contacts unlinked, nothing passes any more. */
export function blockDiver(client: ApiClient, diverId: string): Promise<void> {
  return client.postNoContent('blocks', { diverId });
}

export function unblockDiver(client: ApiClient, diverId: string): Promise<void> {
  return client.delete(`blocks/${segment(diverId)}`);
}
