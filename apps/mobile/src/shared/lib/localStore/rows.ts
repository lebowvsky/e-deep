// The JSON columns of the local base, checked when read: a row written by an older version of the
// app must fail here rather than further in a screen.
import {
  isArrayOf,
  isDateString,
  isNullable,
  isNumber,
  isRecord,
  isString,
} from '@e-deep/client/guards';
import {
  isLiveOr,
  isSyncBuddyRecord,
  isSyncEventRecord,
  isSyncParticipationRecord,
  isSyncRecord,
  isSyncSiteRecord,
  isSyncSiteTombstone,
  isSyncTombstone,
  type ConflictDraft,
  type DiveServerCopy,
  type OutboxBlockReason,
  type OutboxServerCopy,
  type SiteMerge,
  type SyncRecordByTable,
  type SyncTable,
} from '@e-deep/client/sync';
import type { SyncChange, SyncDiveBuddy, SyncDiveWrite } from '@e-deep/shared';

/** A local row does not read as expected. The message names its column only: rows are health data. */
export class MalformedLocalRowError extends Error {
  override readonly name = 'MalformedLocalRowError';
  constructor(column: string) {
    super(`The local database holds a malformed ${column}`);
  }
}

type Guard<T> = (value: unknown) => value is T;

export const RECORD_GUARDS: { [T in SyncTable]: Guard<SyncRecordByTable[T]> } = {
  sites: isSyncSiteRecord,
  buddies: isSyncBuddyRecord,
  events: isSyncEventRecord,
  participations: isSyncParticipationRecord,
};

/** The value of `column` in `row`, `undefined` when it has none. */
export const columnOf = (row: unknown, column: string): unknown =>
  isRecord(row) ? row[column] : undefined;

export function textOf(row: unknown, column: string): string {
  const value = columnOf(row, column);
  if (!isString(value)) throw new MalformedLocalRowError(column);
  return value;
}

export function nullableTextOf(row: unknown, column: string): string | null {
  return columnOf(row, column) === null ? null : textOf(row, column);
}

export function integerOf(row: unknown, column: string): number {
  const value = columnOf(row, column);
  if (typeof value !== 'number') throw new MalformedLocalRowError(column);
  return value;
}

/** The JSON of `column`, checked by `guard`. */
export function jsonOf<T>(row: unknown, column: string, guard: Guard<T>): T {
  const text = textOf(row, column);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    // The message of a parse error may quote the text: replaced.
    throw new MalformedLocalRowError(column);
  }
  if (!guard(value)) throw new MalformedLocalRowError(column);
  return value;
}

export function nullableJsonOf<T>(row: unknown, column: string, guard: Guard<T>): T | null {
  return columnOf(row, column) === null ? null : jsonOf(row, column, guard);
}

// The outbox and the drafts are only ever written by this app from typed values: what tells their
// variants apart and what the screens name a dive with are checked, not every field.

const isStoredBuddy = (value: unknown): value is SyncDiveBuddy =>
  isRecord(value) &&
  isString(value.id) &&
  isString(value.firstName) &&
  isString(value.lastName) &&
  isNullable(isString)(value.levelCode);

const isStoredDive = (value: unknown): value is SyncDiveWrite =>
  isRecord(value) &&
  isRecord(value.event) &&
  isDateString(value.event.startedAt) &&
  isRecord(value.site) &&
  isString(value.site.id) &&
  isString(value.site.name) &&
  isRecord(value.participation) &&
  isArrayOf(isRecord)(value.observations) &&
  isArrayOf(isStoredBuddy)(value.buddies);

export function isStoredChange(value: unknown): value is SyncChange {
  if (!isRecord(value)) return false;
  if (value.kind === 'dive-delete') return isString(value.id) && isString(value.baseUpdatedAt);
  if (value.kind === 'dive') return isStoredDive(value.record);
  return value.kind === 'site' && isRecord(value.record);
}

export function isStoredBlockReason(value: unknown): value is OutboxBlockReason {
  if (!isRecord(value)) return false;
  if (value.kind === 'invalid') return isRecord(value.fieldErrors);
  if (value.kind === 'failed') return isString(value.code);
  return value.kind === 'too-large';
}

export const isSiteMerge = (value: unknown): value is SiteMerge =>
  isRecord(value) && isString(value.id) && isString(value.name) && isString(value.intoId);

const isServedSite = isLiveOr(isSyncSiteRecord, isSyncSiteTombstone);
const isServedEvent = isLiveOr(isSyncEventRecord, isSyncTombstone);
const isServedParticipation = isLiveOr(isSyncParticipationRecord, isSyncTombstone);

function isDiveServerCopy(
  value: Record<string, unknown>,
): value is Record<string, unknown> & DiveServerCopy {
  return (
    value.kind === 'dive' &&
    (value.event === null || isServedEvent(value.event)) &&
    (value.participation === null || isServedParticipation(value.participation))
  );
}

export function isStoredServerCopy(value: unknown): value is NonNullable<OutboxServerCopy> {
  if (!isRecord(value)) return false;
  if (value.kind === 'site') return isServedSite(value.row);
  return value.kind === 'unknown' || isDiveServerCopy(value);
}

/** A draft stored before its date was kept has none. */
type StoredDraft = Omit<ConflictDraft, 'writtenAt'> & { writtenAt?: number | null };

function isStoredDraft(value: unknown): value is StoredDraft {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isStoredChange(value.change) &&
    (value.reason === 'conflict' ||
      value.reason === 'stale-restore' ||
      value.reason === 'purged') &&
    (value.current === null || isSyncRecord(value.current)) &&
    (value.writtenAt === undefined || value.writtenAt === null || isNumber(value.writtenAt))
  );
}

export function toConflictDraft(row: unknown, column: string): ConflictDraft {
  const draft = jsonOf(row, column, isStoredDraft);
  return { ...draft, writtenAt: draft.writtenAt ?? null };
}
