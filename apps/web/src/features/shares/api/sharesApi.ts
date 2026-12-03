// Dive proposals (D80, D84): the inbox, the pre-filling of a proposal, the refusal. Every answer is
// checked at the boundary (`invalid-response` otherwise).
import type {
  ShareListResponse,
  SharePrefill,
  ShareSender,
  ShareSummary,
  ShareTeamMember,
} from '@e-deep/shared';
import type { ApiClient, RequestOptions } from '@/shared/lib/apiClient';
import {
  isArrayOf,
  isDateString,
  isNullable,
  isNullableOneOf,
  isNumber,
  isPositionPair,
  isRecord,
  isString,
} from '@/shared/lib/guards';
import { CURRENT_STRENGTHS, SEA_STATES, TIMES_OF_DAY, WEATHERS } from '@/shared/model/conditions';
import { ENTRY_TYPES } from '@/shared/model/entryType';
import { SITE_TYPES } from '@/shared/model/site';

// ── Guards ─────────────────────────────────────────────────────────────────────────────────────

const isNullableString = isNullable(isString);
const isNullableNumber = isNullable(isNumber);

function isShareSender(value: unknown): value is ShareSender {
  return (
    isRecord(value) &&
    isString(value.firstName) &&
    isNullableString(value.lastName) &&
    isNullableString(value.avatarUrl)
  );
}

function isShareTeamMember(value: unknown): value is ShareTeamMember {
  return (
    isRecord(value) &&
    isString(value.diverId) &&
    isString(value.firstName) &&
    isNullableString(value.lastName)
  );
}

function isSummarySite(value: unknown): value is ShareSummary['site'] {
  return (
    isRecord(value) &&
    isString(value.name) &&
    isNullableString(value.locality) &&
    isNullableString(value.region) &&
    isPositionPair(value.latitude, value.longitude)
  );
}

export function isShareSummary(value: unknown): value is ShareSummary {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isShareSender(value.sender) &&
    isDateString(value.startedAt) &&
    isNumber(value.utcOffsetMinutes) &&
    isString(value.siteName) &&
    isSummarySite(value.site) &&
    isNullableOneOf(ENTRY_TYPES)(value.entryType) &&
    isNullableOneOf(SEA_STATES)(value.seaState) &&
    isNullableString(value.diveCenter) &&
    isArrayOf(isShareTeamMember)(value.team) &&
    isDateString(value.createdAt)
  );
}

export function isShareListResponse(value: unknown): value is ShareListResponse {
  return isRecord(value) && isArrayOf(isShareSummary)(value.shares);
}

function isPrefillEvent(value: unknown): value is SharePrefill['event'] {
  return (
    isRecord(value) &&
    isDateString(value.startedAt) &&
    isNumber(value.utcOffsetMinutes) &&
    isNullableOneOf(ENTRY_TYPES)(value.entryType) &&
    isNullableOneOf(TIMES_OF_DAY)(value.timeOfDay) &&
    isNullableOneOf(WEATHERS)(value.weather) &&
    isNullableNumber(value.airTemperatureC) &&
    isNullableOneOf(SEA_STATES)(value.seaState) &&
    isNullableOneOf(CURRENT_STRENGTHS)(value.currentStrength) &&
    isNullableString(value.diveCenter)
  );
}

function isPrefillSite(value: unknown): value is SharePrefill['site'] {
  return (
    isRecord(value) &&
    isString(value.name) &&
    isNullableString(value.locality) &&
    isNullableString(value.region) &&
    isNullableString(value.area) &&
    isPositionPair(value.latitude, value.longitude) &&
    isNullableOneOf(SITE_TYPES)(value.type)
  );
}

export function isSharePrefill(value: unknown): value is SharePrefill {
  return (
    isRecord(value) &&
    isShareSender(value.sender) &&
    isPrefillEvent(value.event) &&
    isPrefillSite(value.site) &&
    isArrayOf(isShareTeamMember)(value.team)
  );
}

// ── Requests ───────────────────────────────────────────────────────────────────────────────────

/** `GET /api/shares`: the pending proposals whose dive still exists, newest first. */
export function fetchShares(
  client: ApiClient,
  options?: RequestOptions,
): Promise<ShareListResponse> {
  return client.get('shares', isShareListResponse, options);
}

/** `GET /api/shares/:id`: what pre-fills the form. One neutral `404` (unknown, answered, gone). */
export function fetchShare(
  client: ApiClient,
  id: string,
  options?: RequestOptions,
): Promise<SharePrefill> {
  return client.get(`shares/${encodeURIComponent(id)}`, isSharePrefill, options);
}

/** `POST /api/shares/:id/decline`: `204` (replay included), `409 share-unavailable` once accepted. */
export function declineShare(client: ApiClient, id: string): Promise<void> {
  return client.postNoContent(`shares/${encodeURIComponent(id)}/decline`);
}
