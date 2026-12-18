// The answer of `GET /api/sync/pull` at the boundary: every row is written into the local base as
// received, so a page that breaks the contract is refused whole rather than stored.
import type {
  SyncBuddyRecord,
  SyncEventRecord,
  SyncInstant,
  SyncLevel,
  SyncParticipationRecord,
  SyncPullResponse,
  SyncSiteRecord,
  SyncSiteTombstone,
  SyncTombstone,
} from '@e-deep/shared';
import { isDiveObservation } from '../contracts';
import { SUIT_TYPES, TANK_MATERIALS } from '../dives';
import {
  isArrayOf,
  isBoolean,
  isDateString,
  isNullable,
  isNullableOneOf,
  isNumber,
  isOneOf,
  isPositionPair,
  isRecord,
  isString,
} from '../guards';
import {
  CURRENT_STRENGTHS,
  ENTRY_TYPES,
  GAS_MIXES,
  SEA_STATES,
  SITE_ORIGINS,
  SITE_TYPES,
  TIMES_OF_DAY,
  WEATHERS,
} from '../model';

/** `YYYY-MM-DDTHH:MM:SS.ffffffZ` (D-40, D-41): compared as strings, so the format is checked. */
const SYNC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

export function isSyncInstant(value: unknown): value is SyncInstant {
  return isString(value) && SYNC_INSTANT.test(value);
}

const isNullableString = isNullable(isString);
const isNullableNumber = isNullable(isNumber);

/** The instants of a live row. */
const isLiveInstants = (value: Record<string, unknown>): boolean =>
  isSyncInstant(value.updatedAt) && value.deletedAt === null;

export function isSyncTombstone(value: unknown): value is SyncTombstone {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isSyncInstant(value.updatedAt) &&
    isSyncInstant(value.deletedAt)
  );
}

export function isSyncSiteTombstone(value: unknown): value is SyncSiteTombstone {
  return isRecord(value) && isSyncTombstone(value) && isNullableString(value.mergedIntoId);
}

export function isSyncSiteRecord(value: unknown): value is SyncSiteRecord {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.name) &&
    isNullableString(value.locality) &&
    isNullableString(value.region) &&
    isNullableString(value.area) &&
    isPositionPair(value.latitude, value.longitude) &&
    isNullableOneOf(SITE_TYPES)(value.type) &&
    isNullableNumber(value.depthMinM) &&
    isNullableNumber(value.depthMaxM) &&
    isNullableString(value.accessNotes) &&
    isOneOf(value.createdVia, SITE_ORIGINS) &&
    isLiveInstants(value)
  );
}

export function isSyncBuddyRecord(value: unknown): value is SyncBuddyRecord {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.firstName) &&
    isString(value.lastName) &&
    isNullableString(value.certificationLevelId) &&
    isLiveInstants(value)
  );
}

export function isSyncEventRecord(value: unknown): value is SyncEventRecord {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.siteId) &&
    isDateString(value.startedAt) &&
    isNumber(value.utcOffsetMinutes) &&
    isNullableOneOf(ENTRY_TYPES)(value.entryType) &&
    isNullableOneOf(TIMES_OF_DAY)(value.timeOfDay) &&
    isNullableOneOf(WEATHERS)(value.weather) &&
    isNullableNumber(value.airTemperatureC) &&
    isNullableOneOf(SEA_STATES)(value.seaState) &&
    isNullableOneOf(CURRENT_STRENGTHS)(value.currentStrength) &&
    isNullableString(value.diveCenter) &&
    isLiveInstants(value)
  );
}

export function isSyncParticipationRecord(value: unknown): value is SyncParticipationRecord {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.eventId) &&
    isString(value.certificationLevelId) &&
    isNumber(value.maxDepthM) &&
    isNumber(value.durationMin) &&
    isNullableNumber(value.waterTemperatureC) &&
    isNullableNumber(value.visibilityM) &&
    isOneOf(value.gasMix, GAS_MIXES) &&
    isBoolean(value.hasDecompression) &&
    isBoolean(value.stopsOk) &&
    isNullableString(value.notes) &&
    isNullableNumber(value.surfaceWaterTemperatureC) &&
    isNullableNumber(value.safetyStopDurationMin) &&
    isNullableNumber(value.safetyStopDepthM) &&
    isNullable(isBoolean)(value.isRepetitive) &&
    isNullableNumber(value.o2Percent) &&
    isNullableNumber(value.tankVolumeL) &&
    isNullableOneOf(TANK_MATERIALS)(value.tankMaterial) &&
    isNullableNumber(value.startPressureBar) &&
    isNullableNumber(value.endPressureBar) &&
    isNullableOneOf(SUIT_TYPES)(value.suitType) &&
    isNullableNumber(value.suitThicknessMm) &&
    isNullableNumber(value.weightKg) &&
    isArrayOf(isString)(value.buddyIds) &&
    isArrayOf(isDiveObservation)(value.observations) &&
    isLiveInstants(value)
  );
}

export function isSyncLevel(value: unknown): value is SyncLevel {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.agency) &&
    isString(value.code) &&
    isString(value.label) &&
    isNumber(value.rank) &&
    isBoolean(value.isActive)
  );
}

/** A live record of `isLive`, or a tombstone of `isDead`. */
export const isLiveOr =
  <Live, Dead>(
    isLive: (value: unknown) => value is Live,
    isDead: (value: unknown) => value is Dead,
  ) =>
  (value: unknown): value is Live | Dead =>
    isLive(value) || isDead(value);

export function isSyncPullResponse(value: unknown): value is SyncPullResponse {
  return (
    isRecord(value) &&
    isArrayOf(isLiveOr(isSyncSiteRecord, isSyncSiteTombstone))(value.sites) &&
    isArrayOf(isLiveOr(isSyncBuddyRecord, isSyncTombstone))(value.buddies) &&
    isArrayOf(isLiveOr(isSyncEventRecord, isSyncTombstone))(value.events) &&
    isArrayOf(isLiveOr(isSyncParticipationRecord, isSyncTombstone))(value.participations) &&
    isNullable(isArrayOf(isSyncLevel))(value.levels) &&
    isString(value.nextCursor) &&
    isBoolean(value.hasMore) &&
    isSyncInstant(value.serverTime)
  );
}
