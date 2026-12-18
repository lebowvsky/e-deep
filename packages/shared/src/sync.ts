import type { CertificationLevelOption } from './auth.js';
import type { DiveWriteEvent, DiveWriteObservation, DiveWriteParticipation } from './dive-write.js';
import type { SiteOrigin, SiteWriteRequest } from './sites.js';

// Contract of the offline synchronisation of the mobile app (`/api/sync/*`, D54, D-39 to D-45).
// Pull side only: `GET /api/sync/pull?v=1&cursor=&limit=` (D-40).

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
