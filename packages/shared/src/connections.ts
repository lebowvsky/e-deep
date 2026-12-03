// Contract of the connections between divers (docs/plans/buddy-connections.md, D77, D78, D-47 to
// D-53): pseudo, invitation code, connections, blocks and the link of a contact to a connection.
// A connection grants no access to the dives (RG-10).

/** Stored status of a connection (D-47). */
export type ConnectionStatus = 'pending' | 'accepted';

/**
 * A connection seen from the current diver: none, a request I sent, a request I received, or
 * accepted.
 */
export type ConnectionState = 'none' | 'sent' | 'received' | 'accepted';

/** What another diver shows of themself: their profile name and avatar, nothing else. */
export interface DiverCard {
  id: string;
  firstName: string;
  /** `null` for a profile without a last name (D-38). */
  lastName: string | null;
  avatarUrl: string | null;
}

/** `GET /api/me/invite-code` and `POST /api/me/invite-code/rotate`: the link of my QR code. */
export interface InviteCodeResponse {
  /** `<WEB_PUBLIC_URL>/invite/<token>`. */
  url: string;
}

/** Body of `PUT /api/me/handle`. `discoverable` requires a pseudo. */
export interface HandleUpdateRequest {
  /** 3 to 30 characters `[a-z0-9_]` once trimmed and lowercased; `null` removes the pseudo. */
  handle: string | null;
  discoverable: boolean;
}

/** Answer of `PUT /api/me/handle`: the stored (normalised) values. */
export interface HandleResponse {
  handle: string | null;
  discoverable: boolean;
}

/** `GET /api/invites/:token`: who invites me, and where we stand. */
export interface InvitePreview {
  diver: DiverCard;
  connection: ConnectionState;
}

/** A result of `GET /api/divers/search?handle=`. */
export interface DiverSearchResult {
  diver: DiverCard;
  connection: ConnectionState;
}

/** `GET /api/divers/search?handle=`: 0 or 1 result (exact pseudo, discoverable divers only). */
export interface DiverSearchResponse {
  results: DiverSearchResult[];
}

/** A connection of the current diver. */
export interface ConnectionView {
  diver: DiverCard;
  status: ConnectionStatus;
  /** I sent the request (or opened the invitation). */
  requestedByMe: boolean;
  /** ISO 8601 instant (UTC). */
  createdAt: string;
  /** ISO 8601 instant (UTC), `null` while pending. */
  acceptedAt: string | null;
  /** My live contact linked to this diver, if any. */
  linkedBuddyId: string | null;
}

/** `GET /api/connections`: newest first in each list. */
export interface ConnectionsResponse {
  accepted: ConnectionView[];
  received: ConnectionView[];
  sent: ConnectionView[];
}

/** Body of `POST /api/connections/requests`. */
export interface ConnectionRequest {
  diverId: string;
}

/** Body of `POST /api/blocks`. */
export interface BlockRequest {
  diverId: string;
}

export interface BlockedDiver {
  diver: DiverCard;
  /** ISO 8601 instant (UTC). */
  blockedAt: string;
}

/** `GET /api/blocks`: newest first. */
export interface BlockListResponse {
  blocked: BlockedDiver[];
}

/** Body of `PUT /api/buddies/:id/link`: a connected diver, or `null` to unlink. */
export interface BuddyLinkRequest {
  diverId: string | null;
}

/**
 * Body of `POST /api/connections/:diverId/contact`: the names of the new contact, pre-filled by the
 * front from the profile; the last name is typed when the profile has none.
 */
export interface LinkedContactRequest {
  firstName: string;
  lastName: string;
}

/** A live contact of the current diver, as listed by `GET /api/buddies` (D83). */
export interface BuddyListItem {
  id: string;
  firstName: string;
  lastName: string;
  /** The connected diver this contact is linked to (RG-45), `null` when not linked. */
  linkedDiverId: string | null;
  /** Live dives of the current diver with this contact in the team. */
  diveCount: number;
}

/** `GET /api/buddies`: the live contacts, most dives together first, then by name. */
export interface BuddyListResponse {
  buddies: BuddyListItem[];
}

/** A contact (buddy) of the current diver, after a link or a creation from a connection. */
export interface ContactResponse {
  id: string;
  firstName: string;
  lastName: string;
  linkedDiverId: string | null;
}
