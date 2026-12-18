import type { ApiFieldErrors, SyncProtocolVersion } from '@e-deep/shared';
import { DEFAULT_PULL_LIMIT, MAX_PULL_LIMIT } from '../../common/database/sync-pull';
import { ClientOutdatedError } from '../../common/errors/domain-errors';
import { UNKNOWN_PROPERTY_FIELD, validationFailed } from '../../common/validation/field-errors';
import { decodeSyncCursor, type SyncPullCursor } from './sync-cursor';

/** The protocol version this server speaks (D-44). */
export const SYNC_PROTOCOL_VERSION: SyncProtocolVersion = 1;

export interface SyncPullQuery {
  /** `null`: the first pull of the device, or a full sync. */
  readonly cursor: SyncPullCursor | null;
  /** 1 to `MAX_PULL_LIMIT`, `DEFAULT_PULL_LIMIT` when absent. */
  readonly limit: number;
}

const KNOWN_PARAMETERS: ReadonlySet<string> = new Set(['v', 'cursor', 'limit']);

/** Decimal digits only: `1.0`, `1e0`, ` 1` or `0x1` are not integers of the protocol. */
const INTEGER_PATTERN = /^-?\d+$/;

/**
 * Reads the query of `GET /api/sync/pull` by hand rather than through a DTO, so that the order of
 * the checks is the protocol's (D-44): an integer `v` other than the supported one answers `409
 * client-outdated` whatever else is wrong; then every other error is a `400 validation-failed`
 * (`v` absent or not an integer, a malformed cursor, a `limit` out of range, an unknown
 * parameter). No silent clamping of `limit`. The errors never echo a value.
 *
 * @throws {ClientOutdatedError} | {BadRequestException}
 */
export function parseSyncPullQuery(query: Readonly<Record<string, unknown>>): SyncPullQuery {
  const version = readInteger(query.v);
  if (typeof version === 'number' && version !== SYNC_PROTOCOL_VERSION) {
    throw new ClientOutdatedError();
  }

  const fieldErrors: ApiFieldErrors = {};
  if (typeof version === 'string') {
    fieldErrors.v = [version];
  }

  let cursor: SyncPullCursor | null = null;
  if (query.cursor !== undefined) {
    if (typeof query.cursor !== 'string') {
      fieldErrors.cursor = ['type'];
    } else {
      cursor = decodeSyncCursor(query.cursor);
      if (cursor === null) {
        fieldErrors.cursor = ['malformed'];
      }
    }
  }

  let limit = DEFAULT_PULL_LIMIT;
  if (query.limit !== undefined) {
    const value = readInteger(query.limit);
    if (typeof value === 'string') {
      fieldErrors.limit = [value];
    } else if (value < 1) {
      fieldErrors.limit = ['min'];
    } else if (value > MAX_PULL_LIMIT) {
      fieldErrors.limit = ['max'];
    } else {
      limit = value;
    }
  }

  if (Object.keys(query).some((key) => !KNOWN_PARAMETERS.has(key))) {
    fieldErrors[UNKNOWN_PROPERTY_FIELD] = ['unknown'];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw validationFailed(fieldErrors);
  }
  return { cursor, limit };
}

/**
 * The integer `value` spells, or the code of why it is none (`required`, `type`, `integer`). A
 * very long one reads as a huge number (or `Infinity`): still an integer, out of any range.
 */
function readInteger(value: unknown): number | 'required' | 'type' | 'integer' {
  if (value === undefined) {
    return 'required';
  }
  if (typeof value !== 'string') {
    // A repeated parameter (`?v=1&v=1`) arrives as an array.
    return 'type';
  }
  return INTEGER_PATTERN.test(value) ? Number(value) : 'integer';
}
