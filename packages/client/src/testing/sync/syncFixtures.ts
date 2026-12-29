import type {
  SyncBuddyRecord,
  SyncChange,
  SyncDiveBuddy,
  SyncDiveWrite,
  SyncInstant,
  SyncPushResponse,
  SyncSiteWrite,
  SyncEventRecord,
  SyncLevel,
  SyncParticipationRecord,
  SyncPullResponse,
  SyncSiteRecord,
  SyncSiteTombstone,
  SyncTombstone,
} from '@e-deep/shared';
import { baseUpdatedAtOf, outboxIdOf, type OutboxBlockReason, type OutboxEntry } from '../../sync';

// Rows of `GET /api/sync/pull` for the tests of the sync protocol, every field written out.

export const T1 = '2026-12-01T10:00:00.000001Z';
export const T2 = '2026-12-02T10:00:00.000002Z';
export const T3 = '2026-12-03T10:00:00.000003Z';

export function syncSite(id: string, overrides: Partial<SyncSiteRecord> = {}): SyncSiteRecord {
  return {
    id,
    name: `Site ${id}`,
    locality: null,
    region: null,
    area: null,
    latitude: null,
    longitude: null,
    type: null,
    depthMinM: null,
    depthMaxM: null,
    accessNotes: null,
    createdVia: 'quick',
    updatedAt: T1,
    deletedAt: null,
    ...overrides,
  };
}

export function syncBuddy(id: string, overrides: Partial<SyncBuddyRecord> = {}): SyncBuddyRecord {
  return {
    id,
    firstName: 'Lucas',
    lastName: 'Martin',
    certificationLevelId: null,
    updatedAt: T1,
    deletedAt: null,
    ...overrides,
  };
}

export function syncEvent(
  id: string,
  siteId: string,
  overrides: Partial<SyncEventRecord> = {},
): SyncEventRecord {
  return {
    id,
    siteId,
    startedAt: '2026-04-09T10:05:00+02:00',
    utcOffsetMinutes: 120,
    entryType: null,
    timeOfDay: null,
    weather: null,
    airTemperatureC: null,
    seaState: null,
    currentStrength: null,
    diveCenter: null,
    updatedAt: T1,
    deletedAt: null,
    ...overrides,
  };
}

export function syncParticipation(
  id: string,
  eventId: string,
  overrides: Partial<SyncParticipationRecord> = {},
): SyncParticipationRecord {
  return {
    id,
    eventId,
    certificationLevelId: 'level-n1',
    maxDepthM: 18.5,
    durationMin: 42,
    waterTemperatureC: null,
    visibilityM: null,
    gasMix: 'AIR',
    hasDecompression: false,
    stopsOk: true,
    notes: null,
    surfaceWaterTemperatureC: null,
    safetyStopDurationMin: null,
    safetyStopDepthM: null,
    isRepetitive: null,
    o2Percent: null,
    tankVolumeL: null,
    tankMaterial: null,
    startPressureBar: null,
    endPressureBar: null,
    suitType: null,
    suitThicknessMm: null,
    weightKg: null,
    buddyIds: [],
    observations: [],
    updatedAt: T1,
    deletedAt: null,
    ...overrides,
  };
}

export function tombstone(id: string): SyncTombstone {
  return { id, updatedAt: T2, deletedAt: T2 };
}

export function siteTombstone(id: string, mergedIntoId: string | null = null): SyncSiteTombstone {
  return { id, updatedAt: T2, deletedAt: T2, mergedIntoId };
}

export function syncLevel(id: string, overrides: Partial<SyncLevel> = {}): SyncLevel {
  return {
    id,
    agency: 'FFESSM',
    code: id.toUpperCase(),
    label: `Niveau ${id}`,
    rank: 1,
    isActive: true,
    ...overrides,
  };
}

/** A last page with nothing in it, to complete with the rows of a test. */
export function syncPage(overrides: Partial<SyncPullResponse> = {}): SyncPullResponse {
  return {
    sites: [],
    buddies: [],
    events: [],
    participations: [],
    levels: null,
    nextCursor: 'cursor-end',
    hasMore: false,
    serverTime: T3,
    ...overrides,
  };
}

// Changes of the outbox and answers of `POST /api/sync/push`.

/** A site as the push sends it (`baseUpdatedAt`: `null` for a creation). */
export function syncSiteWrite(
  id: string,
  baseUpdatedAt: SyncInstant | null,
  overrides: Partial<SyncSiteWrite> = {},
): SyncSiteWrite {
  return {
    id,
    name: `Site ${id}`,
    locality: null,
    region: null,
    area: null,
    latitude: null,
    longitude: null,
    type: null,
    depthMinM: null,
    depthMaxM: null,
    accessNotes: null,
    createdVia: 'quick',
    baseUpdatedAt,
    ...overrides,
  };
}

/** A whole dive as the push sends it, at an existing site of `siteId`. */
export function syncDiveWrite(
  eventId: string,
  siteId: string,
  baseUpdatedAt: SyncInstant | null,
  overrides: Partial<SyncDiveWrite> = {},
): SyncDiveWrite {
  return {
    event: {
      id: eventId,
      siteId,
      startedAt: '2026-04-09T10:05:00+02:00',
      utcOffsetMinutes: 120,
      entryType: null,
      timeOfDay: null,
      weather: null,
      airTemperatureC: null,
      seaState: null,
      currentStrength: null,
      diveCenter: null,
    },
    participation: {
      maxDepthM: 18.5,
      durationMin: 42,
      waterTemperatureC: null,
      visibilityM: null,
      gasMix: 'AIR',
      hasDecompression: false,
      stopsOk: true,
      notes: null,
      surfaceWaterTemperatureC: null,
      safetyStopDurationMin: null,
      safetyStopDepthM: null,
      isRepetitive: null,
      o2Percent: null,
      tankVolumeL: null,
      tankMaterial: null,
      startPressureBar: null,
      endPressureBar: null,
      suitType: null,
      suitThicknessMm: null,
      weightKg: null,
    },
    observations: [],
    site: { id: siteId, name: `Site ${siteId}`, isNew: false },
    buddies: [],
    baseUpdatedAt,
    ...overrides,
  };
}

export const siteChange = (
  id: string,
  baseUpdatedAt: SyncInstant | null,
  overrides: Partial<SyncSiteWrite> = {},
): SyncChange => ({ kind: 'site', record: syncSiteWrite(id, baseUpdatedAt, overrides) });

export const diveChange = (
  eventId: string,
  siteId: string,
  baseUpdatedAt: SyncInstant | null,
  overrides: Partial<SyncDiveWrite> = {},
): SyncChange => ({
  kind: 'dive',
  record: syncDiveWrite(eventId, siteId, baseUpdatedAt, overrides),
});

/** An answer of the push with these results. */
export function syncPushAnswer(results: SyncPushResponse['results']): SyncPushResponse {
  return { results, serverTime: T3 };
}

/** An existing buddy of a pushed dive. */
export function syncDiveBuddy(id: string): SyncDiveBuddy {
  return { id, firstName: 'Lucas', lastName: 'Martin', levelCode: null, isNew: false };
}

export const diveDeleteChange = (id: string, baseUpdatedAt: SyncInstant): SyncChange => ({
  kind: 'dive-delete',
  id,
  baseUpdatedAt,
});

/**
 * The outbox entry of `change`, keyed as `outboxIdOf` keys it. By default never sent, and with
 * the server copy a write recorded without local rows gets: `null` for a creation, `unknown`
 * otherwise.
 */
export function outboxEntry(
  seq: number,
  change: SyncChange,
  blocked: OutboxBlockReason | null = null,
  overrides: Partial<Omit<OutboxEntry, 'id' | 'seq' | 'change' | 'blocked'>> = {},
): OutboxEntry {
  return {
    id: outboxIdOf(change),
    seq,
    change,
    blocked,
    serverCopy: baseUpdatedAtOf(change) === null ? null : { kind: 'unknown' },
    sent: false,
    deleteAfterCreation: false,
    writtenAt: null,
    ...overrides,
  };
}
