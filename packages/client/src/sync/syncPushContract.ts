// The answer of `POST /api/sync/push` at the boundary: its results settle the outbox and their
// `current` is written into the local base, so an answer that breaks the contract is refused whole.
import type {
  ApiFieldErrors,
  SyncPushResponse,
  SyncPushResult,
  SyncRecord,
  SyncRecordFailureCode,
  SyncRejectReason,
} from '@e-deep/shared';
import { isArrayOf, isNullable, isOneOf, isRecord, isString } from '../guards';
import {
  isLiveOr,
  isSyncEventRecord,
  isSyncInstant,
  isSyncParticipationRecord,
  isSyncSiteRecord,
  isSyncSiteTombstone,
  isSyncTombstone,
} from './syncPullContract';

const REJECT_REASONS: readonly SyncRejectReason[] = ['conflict', 'stale-restore', 'merged'];

const FAILURE_CODES: readonly SyncRecordFailureCode[] = [
  'not-found',
  'identifier-conflict',
  'invalid-reference',
  'inactive-certification-level',
  'buddy-link-conflict',
  'duplicate-observation',
  'too-many-observations',
  'unsupported-contract-value',
];

const isFieldErrors = (value: unknown): value is ApiFieldErrors =>
  isRecord(value) && Object.values(value).every(isArrayOf(isString));

/** The server state of a rejected record, in the shapes of the pull. */
export function isSyncRecord(value: unknown): value is SyncRecord {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case 'site':
      return isLiveOr(isSyncSiteRecord, isSyncSiteTombstone)(value.row);
    case 'dive':
      return (
        isLiveOr(isSyncEventRecord, isSyncTombstone)(value.event) &&
        isLiveOr(isSyncParticipationRecord, isSyncTombstone)(value.participation)
      );
    default:
      return false;
  }
}

export function isSyncPushResult(value: unknown): value is SyncPushResult {
  if (!isRecord(value)) return false;
  switch (value.status) {
    case 'applied':
      return isString(value.id) && isSyncInstant(value.updatedAt);
    case 'rejected':
      return (
        isString(value.id) &&
        isOneOf(value.reason, REJECT_REASONS) &&
        isNullable(isSyncRecord)(value.current)
      );
    case 'invalid':
      return isNullable(isString)(value.id) && isFieldErrors(value.fieldErrors);
    case 'failed':
      return isString(value.id) && isOneOf(value.code, FAILURE_CODES);
    default:
      return false;
  }
}

export function isSyncPushResponse(value: unknown): value is SyncPushResponse {
  return (
    isRecord(value) && isArrayOf(isSyncPushResult)(value.results) && isSyncInstant(value.serverTime)
  );
}
