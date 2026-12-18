import { isUUID } from 'class-validator';
import {
  isSyncInstant,
  syncInstantFromMicros,
  syncInstantMicros,
  type SyncInstant,
} from '../../common/sync/sync-instant';
import type { SyncCursor } from '../../common/sync/sync.types';

// Cursor of the sync pull (D-40): JSON in base64url, opaque to the client. Not signed: it only
// says where to resume, and every read filters by the owner in SQL, so a forged cursor reads
// nothing more than the caller's own rows. Decoded strictly: anything the server would not have
// written is refused.

/** Format of the cursor itself, independent from the protocol version `v`. */
export const SYNC_CURSOR_FORMAT = 1;

/** The tables of a page, in the order they are read (D-03). */
export const SYNC_TABLES = ['sites', 'buddies', 'events', 'participations'] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

/**
 * `start`: issued by the last page of a session (nothing more to read); the next session resumes
 * from it, rewound by the window of D-03. `continue`: the session goes on, no rewind.
 */
export type SyncPullPhase = 'start' | 'continue';

export interface SyncPullCursor {
  readonly phase: SyncPullPhase;
  /** `serverTime` of the page that issued it: older than the purge horizon, a full sync is due. */
  readonly issuedAt: SyncInstant;
  /** Latest change of the certification levels the client received (`null`: no level). */
  readonly levelsAt: SyncInstant | null;
  /** Per table, the last row read; `null` when none was ever read. */
  readonly tables: Readonly<Record<SyncTable, SyncCursor | null>>;
}

/** Longest encoded cursor accepted: four sub-cursors fit in about 750 characters. */
export const MAX_ENCODED_CURSOR_LENGTH = 1_024;

/** Window of D-03: a row committed late with an earlier `updated_at` is read again. */
export const SYNC_PULL_WINDOW_MICROS = 5_000_000n;

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

const CURSOR_KEYS = ['v', 'phase', 'issuedAt', 'levelsAt', ...SYNC_TABLES] as const;
const SUB_CURSOR_KEYS = ['updatedAt', 'id'] as const;

/** The opaque form sent to the client; keys always in the same order. */
export function encodeSyncCursor(cursor: SyncPullCursor): string {
  const json = JSON.stringify({
    v: SYNC_CURSOR_FORMAT,
    phase: cursor.phase,
    issuedAt: cursor.issuedAt,
    levelsAt: cursor.levelsAt,
    sites: cursor.tables.sites,
    buddies: cursor.tables.buddies,
    events: cursor.tables.events,
    participations: cursor.tables.participations,
  });
  return Buffer.from(json, 'utf8').toString('base64url');
}

/**
 * The cursor `encoded` stands for, or `null` for anything `encodeSyncCursor` would not have
 * written: too long, not canonical base64url, not JSON, a missing or extra key, another format, a
 * malformed instant, an id that is not a UUID. Never says why, never echoes the value.
 */
export function decodeSyncCursor(encoded: string): SyncPullCursor | null {
  if (
    encoded.length === 0 ||
    encoded.length > MAX_ENCODED_CURSOR_LENGTH ||
    !BASE64URL_PATTERN.test(encoded)
  ) {
    return null;
  }
  const bytes = Buffer.from(encoded, 'base64url');
  // Canonical form only: no trailing bits, nothing Node would silently drop.
  if (bytes.toString('base64url') !== encoded) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
  return toPullCursor(parsed);
}

/**
 * The sub-cursors a page reads from: as is between two pages of a session, rewound by the window
 * of D-03 on its first page (`start`), so that a row committed after the previous session's
 * snapshot with an earlier `updated_at` is not missed.
 */
export function effectiveTableCursors(
  cursor: SyncPullCursor,
): Readonly<Record<SyncTable, SyncCursor | null>> {
  if (cursor.phase === 'continue') {
    return cursor.tables;
  }
  const rewind = (sub: SyncCursor | null): SyncCursor | null =>
    sub === null
      ? null
      : {
          updatedAt: syncInstantFromMicros(
            syncInstantMicros(sub.updatedAt) - SYNC_PULL_WINDOW_MICROS,
          ),
          id: sub.id,
        };
  return {
    sites: rewind(cursor.tables.sites),
    buddies: rewind(cursor.tables.buddies),
    events: rewind(cursor.tables.events),
    participations: rewind(cursor.tables.participations),
  };
}

function toPullCursor(value: unknown): SyncPullCursor | null {
  if (!hasExactKeys(value, CURSOR_KEYS)) {
    return null;
  }
  const { v, phase, issuedAt, levelsAt } = value;
  if (v !== SYNC_CURSOR_FORMAT || (phase !== 'start' && phase !== 'continue')) {
    return null;
  }
  const issued = toCursorInstant(issuedAt);
  const levels = levelsAt === null ? null : toCursorInstant(levelsAt);
  if (issued === null || (levelsAt !== null && levels === null)) {
    return null;
  }
  const sites = toSubCursor(value.sites);
  const buddies = toSubCursor(value.buddies);
  const events = toSubCursor(value.events);
  const participations = toSubCursor(value.participations);
  if (
    sites === undefined ||
    buddies === undefined ||
    events === undefined ||
    participations === undefined
  ) {
    return null;
  }
  return {
    phase,
    issuedAt: issued,
    levelsAt: levels,
    tables: { sites, buddies, events, participations },
  };
}

/** `null` for a table never read, `undefined` for a malformed sub-cursor. */
function toSubCursor(value: unknown): SyncCursor | null | undefined {
  if (value === null) {
    return null;
  }
  if (!hasExactKeys(value, SUB_CURSOR_KEYS)) {
    return undefined;
  }
  const updatedAt = toCursorInstant(value.updatedAt);
  if (updatedAt === null || typeof value.id !== 'string' || !isUUID(value.id, 'all')) {
    return undefined;
  }
  return { updatedAt, id: value.id };
}

/**
 * An instant the server could have written: a `SyncInstant` from the Unix epoch on (the server's
 * clock never gives an earlier one; this also keeps a rewound instant within PostgreSQL's range).
 */
function toCursorInstant(value: unknown): SyncInstant | null {
  return typeof value === 'string' && isSyncInstant(value) && syncInstantMicros(value) >= 0n
    ? value
    : null;
}

function hasExactKeys<K extends string>(
  value: unknown,
  keys: readonly K[],
): value is Record<K, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
