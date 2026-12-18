import type {
  SyncBuddyRecord,
  SyncEventRecord,
  SyncLevel,
  SyncParticipationRecord,
  SyncPullResponse,
  SyncSiteRecord,
  SyncSiteTombstone,
  SyncTombstone,
} from '@e-deep/shared';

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
