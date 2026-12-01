import type { CurrentStrength, EntryType, SeaState, TimeOfDay, Weather } from './dives.js';
import type { SiteType } from './sites.js';

// Dive proposals between connected divers (docs/plans/buddy-connections.md lot 2, D76, D80,
// D-46, D-51, D-52): the recipient receives the event of a dive and a filtered dive team, never
// the participation of the sender (depths, times, gas, notes…).

/** Stored status of a proposal (D-51). */
export type ShareStatus = 'pending' | 'accepted' | 'declined';

/** The sender, from their profile. */
export interface ShareSender {
  firstName: string;
  lastName: string | null;
  avatarUrl: string | null;
}

/** A pending proposal of the inbox. */
export interface ShareSummary {
  id: string;
  sender: ShareSender;
  /** Instant of the immersion, ISO 8601 (UTC). */
  startedAt: string;
  utcOffsetMinutes: number;
  siteName: string;
  /** When the proposal was made, ISO 8601 (UTC). */
  createdAt: string;
}

/** `GET /api/shares`: the pending proposals whose dive still exists, newest first. */
export interface ShareListResponse {
  shares: ShareSummary[];
}

/** A member of the pre-filled dive team: the sender, or a diver connected to the recipient. */
export interface ShareTeamMember {
  diverId: string;
  firstName: string;
  lastName: string | null;
}

/**
 * `GET /api/shares/:id`: what pre-fills the recipient's form. Only the event, a snapshot of the
 * site and the filtered dive team (RG-52).
 */
export interface SharePrefill {
  sender: ShareSender;
  event: {
    /** ISO 8601 (UTC). */
    startedAt: string;
    utcOffsetMinutes: number;
    entryType: EntryType | null;
    timeOfDay: TimeOfDay | null;
    weather: Weather | null;
    airTemperatureC: number | null;
    seaState: SeaState | null;
    currentStrength: CurrentStrength | null;
    diveCenter: string | null;
  };
  /** The sender's site at the time of reading, to create the recipient's own (`site.details`). */
  site: {
    name: string;
    locality: string | null;
    region: string | null;
    area: string | null;
    latitude: number | null;
    longitude: number | null;
    type: SiteType | null;
  };
  team: ShareTeamMember[];
}
