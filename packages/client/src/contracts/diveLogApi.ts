// The dive log (`GET /dives`), read by the dive pages and by the sites: one contract check.
import type { DiveBuddyRef, DiveLogResponse, DiveSiteRef, DiveSummary } from '@e-deep/shared';
import type { ApiClient, RequestOptions } from '../http';
import {
  isArrayOf,
  isDateString,
  isNullable,
  isNullableOneOf,
  isNumber,
  isOneOf,
  isRecord,
  isString,
} from '../guards';
import { ENTRY_TYPES } from '../model';
import { GAS_MIXES } from '../model';

function isSiteRef(value: unknown): value is DiveSiteRef {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.name) &&
    isNullable(isString)(value.locality) &&
    isNullable(isString)(value.region)
  );
}

export function isBuddyRef(value: unknown): value is DiveBuddyRef {
  return (
    isRecord(value) && isString(value.id) && isString(value.firstName) && isString(value.lastName)
  );
}

export function isDiveSummary(value: unknown): value is DiveSummary {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isNumber(value.number) &&
    isDateString(value.date) &&
    isNumber(value.utcOffsetMinutes) &&
    isSiteRef(value.site) &&
    isNumber(value.depthMaxM) &&
    isNumber(value.durationMin) &&
    isNullable(isNumber)(value.temperatureC) &&
    isOneOf(value.gasMix, GAS_MIXES) &&
    isNullable(isString)(value.notes) &&
    isArrayOf(isBuddyRef)(value.buddies) &&
    isNullableOneOf(ENTRY_TYPES)(value.entryType) &&
    isNullable(isString)(value.diveCenter)
  );
}

export function isDiveLogResponse(value: unknown): value is DiveLogResponse {
  return isRecord(value) && isArrayOf(isDiveSummary)(value.dives);
}

/** `GET /dives`: the whole live log of the current diver, latest first. */
export function fetchDiveLog(
  client: ApiClient,
  options?: RequestOptions,
): Promise<DiveLogResponse> {
  return client.get('dives', isDiveLogResponse, options);
}
