// The dive detail (`GET /dives/:id`) at the boundary: its guards and the request. The conversion to
// the view model stays in each app.
import type {
  CertificationLevelRef,
  DiveDetail,
  DiveDetailBuddy,
  DiveObservation,
} from '@e-deep/shared';
import { isBuddyRef, isDiveSummary } from './diveLogApi';
import { ApiError, type ApiClient, type RequestOptions } from '../http';
import {
  isArrayOf,
  isBoolean,
  isDateString,
  isNullable,
  isNullableOneOf,
  isNumber,
  isPositionPair,
  isRecord,
  isString,
} from '../guards';
import {
  CURRENT_STRENGTHS,
  ENTRY_TYPES,
  SEA_STATES,
  SUIT_TYPES,
  TANK_MATERIALS,
  TIMES_OF_DAY,
  WEATHERS,
} from '../dives/unions';

// ── Guards (the contract is checked at the boundary, `invalid-response` otherwise) ─────────────

export function isCertificationLevelRef(value: unknown): value is CertificationLevelRef {
  return isRecord(value) && isString(value.agency) && isString(value.code) && isString(value.label);
}

export function isDiveObservation(value: unknown): value is DiveObservation {
  return isRecord(value) && isString(value.label) && isNullable(isNumber)(value.count);
}

/** A buddy of the detail: the list's buddy plus the level of their contact card. */
function isDiveDetailBuddy(value: unknown): value is DiveDetailBuddy {
  return isRecord(value) && isNullable(isCertificationLevelRef)(value.level) && isBuddyRef(value);
}

const isNullableNumber = isNullable(isNumber);
const isNullableString = isNullable(isString);

function isSharedBy(value: unknown): value is NonNullable<DiveDetail['sharedBy']> {
  return isRecord(value) && isString(value.firstName) && isNullableString(value.lastName);
}

export function isDiveDetail(value: unknown): value is DiveDetail {
  return (
    isRecord(value) &&
    isRecord(value.site) &&
    isPositionPair(value.site.latitude, value.site.longitude) &&
    isNullableString(value.site.area) &&
    isArrayOf(isDiveDetailBuddy)(value.buddies) &&
    isNullableNumber(value.visibilityM) &&
    isBoolean(value.hadDecompression) &&
    isBoolean(value.stopsOk) &&
    isCertificationLevelRef(value.diverLevel) &&
    isNullableOneOf(ENTRY_TYPES)(value.entryType) &&
    isNullableOneOf(TIMES_OF_DAY)(value.timeOfDay) &&
    isNullableOneOf(WEATHERS)(value.weather) &&
    isNullableNumber(value.airTemperatureC) &&
    isNullableOneOf(SEA_STATES)(value.seaState) &&
    isNullableOneOf(CURRENT_STRENGTHS)(value.currentStrength) &&
    isNullableString(value.diveCenter) &&
    isNullableNumber(value.surfaceTemperatureC) &&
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
    isArrayOf(isDiveObservation)(value.observations) &&
    isNullable(isSharedBy)(value.sharedBy) &&
    isDateString(value.createdAt) &&
    isDateString(value.updatedAt) &&
    isDiveSummary(value)
  );
}

// ── Requests ──────────────────────────────────────────────────────────────────────────────────

/** `GET /dives/:id`: 404 (`http` error) when the dive is not the current diver's. */
export function fetchDive(
  client: ApiClient,
  id: string,
  options?: RequestOptions,
): Promise<DiveDetail> {
  return client.get(`dives/${encodeURIComponent(id)}`, isDiveDetail, options);
}

/**
 * HTTP statuses of `GET /dives/:id` that mean « no such dive for this diver »: 404 (unknown, deleted
 * or another diver's dive, deliberately indistinguishable) and 400 (malformed id, e.g. a URL typed
 * by hand). Neither will change on a retry.
 */
const DIVE_NOT_FOUND_STATUSES: readonly number[] = [400, 404];

export function isDiveNotFound(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.kind === 'http' &&
    error.status !== undefined &&
    DIVE_NOT_FOUND_STATUSES.includes(error.status)
  );
}
