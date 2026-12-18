import type { CertificationLevelOption } from './auth.js';
import type {
  ApiFieldErrors,
  DiveWriteBuddy,
  DiveWriteEvent,
  DiveWriteObservation,
  DiveWriteParticipation,
  DiveWriteRequest,
} from './dive-write.js';
import type { SiteCreateRequest, SiteOrigin, SiteWriteRequest } from './sites.js';

// Contract of the offline synchronisation of the mobile app (`/api/sync/*`, D54, D-39 to D-45):
// `GET /api/sync/pull?v=1&cursor=&limit=` (D-40) and `POST /api/sync/push` (D-39, D-41, D85).

/** Version of the protocol; any other `v` answers `409 client-outdated` (D-44). */
export type SyncProtocolVersion = 1;

/**
 * An instant of the protocol at PostgreSQL's precision (D-40, D-41): ISO 8601 in UTC with exactly
 * six fractional digits, `YYYY-MM-DDTHH:MM:SS.ffffffZ`. Compare two of them as served, never
 * through a JS `Date` (milliseconds only).
 */
export type SyncInstant = string;

/** A deleted row: its id and instants only, never a copy of its data (health data). */
export interface SyncTombstone {
  id: string;
  updatedAt: SyncInstant;
  deletedAt: SyncInstant;
}

/** A deleted site; `mergedIntoId` names the site its dives moved to when it was merged (RG-35). */
export type SyncSiteTombstone = SyncTombstone & { mergedIntoId: string | null };

/** A live row: every field present, `null` when not entered (D-22). */
export type SyncLive<T> = T & { updatedAt: SyncInstant; deletedAt: null };

export type SyncSiteRecord = SyncLive<SiteWriteRequest & { createdVia: SiteOrigin }>;

export type SyncBuddyRecord = SyncLive<{
  id: string;
  firstName: string;
  lastName: string;
  /** Id of a level of `SyncPullResponse.levels`, inactive ones included. */
  certificationLevelId: string | null;
}>;

/** `startedAt` in the format of the write contract (`2026-04-09T10:05:00+02:00`). */
export type SyncEventRecord = SyncLive<DiveWriteEvent>;

export type SyncParticipationRecord = SyncLive<
  DiveWriteParticipation & {
    id: string;
    eventId: string;
    /** The diver's level at the time of the dive (D-09), possibly inactive since. */
    certificationLevelId: string;
    buddyIds: string[];
    /** In the order the diver entered them. */
    observations: DiveWriteObservation[];
  }
>;

/** A certification level as the client keeps it: its order and whether it can still be chosen. */
export type SyncLevel = CertificationLevelOption & { rank: number; isActive: boolean };

/** `200` of `GET /api/sync/pull`: one page, read in one snapshot of the server. */
export interface SyncPullResponse {
  sites: Array<SyncSiteRecord | SyncSiteTombstone>;
  buddies: Array<SyncBuddyRecord | SyncTombstone>;
  events: Array<SyncEventRecord | SyncTombstone>;
  participations: Array<SyncParticipationRecord | SyncTombstone>;
  /**
   * Every level, inactive ones included, on a pull without cursor and whenever they changed since
   * the cursor; `null` otherwise.
   */
  levels: SyncLevel[] | null;
  /** Opaque; to send back as `cursor`, on the next page or at the next session. */
  nextCursor: string;
  hasMore: boolean;
  serverTime: SyncInstant;
}

// Push (D-39, D-41, D-44, D85, D-54).

/**
 * A site written by the mobile app. `createdVia` only counts on creation (RG-34); the push never
 * deletes a site.
 */
export type SyncSiteWrite = SiteCreateRequest & {
  /** `updatedAt` of the site as last pulled; `null` for a creation (D-41). */
  baseUpdatedAt: SyncInstant | null;
};

/** A buddy of a pushed dive: no `linkedDiverId`, links are made on the web only (D85). */
export type SyncDiveBuddy = Omit<DiveWriteBuddy, 'linkedDiverId'>;

/**
 * A whole dive written by the mobile app: the write contract of the web, without `fromShareId`
 * (no acceptance of a proposal from the mobile app in V1, D85).
 */
export type SyncDiveWrite = Omit<DiveWriteRequest, 'fromShareId' | 'buddies' | 'baseUpdatedAt'> & {
  buddies: SyncDiveBuddy[];
  /** `max(event.updatedAt, participation.updatedAt)` as last pulled; `null` for a creation. */
  baseUpdatedAt: SyncInstant | null;
};

export type SyncChange =
  | { kind: 'site'; record: SyncSiteWrite }
  | { kind: 'dive'; record: SyncDiveWrite }
  | { kind: 'dive-delete'; id: string; baseUpdatedAt: SyncInstant };

/** Body of `POST /api/sync/push`. */
export interface SyncPushRequest {
  protocolVersion: SyncProtocolVersion;
  /** `serverTime` of the last complete pull; older than the purge horizon: `409 full-sync-required`. */
  lastPulledAt: SyncInstant;
  /** 1 to 25 changes, applied in order, each in its own transaction. */
  changes: SyncChange[];
}

/**
 * - `conflict`: the server row changed since `baseUpdatedAt` (D-41), or a creation replayed with
 *   another content.
 * - `stale-restore`: a live write onto a deletion the client has not seen (D-12 a).
 * - `merged`: the site was merged into another (RG-36); see `mergedIntoId` of `current`.
 */
export type SyncRejectReason = 'conflict' | 'stale-restore' | 'merged';

/** Business failure of one record; sending it again unchanged gives the same answer. */
export type SyncRecordFailureCode =
  | 'not-found'
  | 'identifier-conflict'
  | 'invalid-reference'
  | 'inactive-certification-level'
  | 'buddy-link-conflict'
  | 'duplicate-observation'
  | 'too-many-observations'
  | 'unsupported-contract-value';

/** The server state of a rejected record, in the shapes of the pull. */
export type SyncRecord =
  | { kind: 'site'; row: SyncSiteRecord | SyncSiteTombstone }
  | {
      kind: 'dive';
      event: SyncEventRecord | SyncTombstone;
      participation: SyncParticipationRecord | SyncTombstone;
    };

export type SyncPushResult =
  | { status: 'applied'; id: string; updatedAt: SyncInstant }
  | { status: 'rejected'; id: string; reason: SyncRejectReason; current: SyncRecord | null }
  /** `fieldErrors` keyed by their path in the body (`changes.1.record.participation.maxDepthM`). */
  | { status: 'invalid'; id: string | null; fieldErrors: ApiFieldErrors }
  | { status: 'failed'; id: string; code: SyncRecordFailureCode };

/** `200` of `POST /api/sync/push`. */
export interface SyncPushResponse {
  /** One per change, same length and order as `changes`. */
  results: SyncPushResult[];
  serverTime: SyncInstant;
}
