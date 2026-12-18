declare const syncInstantBrand: unique symbol;

/**
 * An instant of the synchronisation at PostgreSQL's precision (D-41): ISO 8601 in UTC with exactly
 * six fractional digits, `YYYY-MM-DDTHH:MM:SS.ffffffZ`, the format `pullPage` emits for its cursor
 * (`syncInstantSql`). A JS `Date` keeps milliseconds only: two writes within the same millisecond
 * would compare equal, so a server change made just after the client's base would go unseen.
 *
 * Branded: only `toSyncInstant` (strict) and the server's own SQL rendering make one.
 */
export type SyncInstant = string & { readonly [syncInstantBrand]: true };

const SYNC_INSTANT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.(\d{6})Z$/;

/** Microseconds in a millisecond, to convert between a `SyncInstant` and a `Date`. */
export const MICROSECONDS_PER_MILLISECOND = 1_000n;

/**
 * Microseconds since the Unix epoch, or `null` for anything but the exact format of a
 * `SyncInstant` naming a real instant (no offset, no other precision, no `2026-02-30`, no leap
 * second).
 */
function parseMicroseconds(value: string): bigint | null {
  const match = SYNC_INSTANT_PATTERN.exec(value);
  if (match === null) {
    return null;
  }
  const [, year, month, day, hours, minutes, seconds, micros] = match.map(Number);
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hours === undefined ||
    minutes === undefined ||
    seconds === undefined ||
    micros === undefined
  ) {
    return null;
  }
  // `setUTCFullYear`, not `Date.UTC`: the latter reads years 0 to 99 as 1900 to 1999.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hours, minutes, seconds, 0);
  // Out-of-range fields roll over (`2026-02-30` becomes March 2): refused by the round trip.
  const exact =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    date.getUTCHours() === hours &&
    date.getUTCMinutes() === minutes &&
    date.getUTCSeconds() === seconds;
  return exact ? BigInt(date.getTime()) * MICROSECONDS_PER_MILLISECOND + BigInt(micros) : null;
}

/** Whether `value` is a well-formed `SyncInstant`. */
export function isSyncInstant(value: string): value is SyncInstant {
  return parseMicroseconds(value) !== null;
}

/**
 * Brands `value` after a strict check.
 *
 * @throws {Error} for anything but the exact format (the message never quotes the value).
 */
export function toSyncInstant(value: string): SyncInstant {
  if (!isSyncInstant(value)) {
    throw new Error('Invalid sync instant');
  }
  return value;
}

/** Microseconds since the Unix epoch. */
export function syncInstantMicros(instant: SyncInstant): bigint {
  const micros = parseMicroseconds(instant);
  if (micros === null) {
    // Unreachable through the brand; kept so that a bypassed brand fails loudly.
    throw new Error('Invalid sync instant');
  }
  return micros;
}

/** Negative when `left` is earlier, positive when later, `0` for the same microsecond. */
export function compareSyncInstants(left: SyncInstant, right: SyncInstant): number {
  const difference = syncInstantMicros(left) - syncInstantMicros(right);
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

const MICROSECONDS_PER_SECOND = 1_000_000n;

/**
 * The `SyncInstant` `micros` microseconds after the Unix epoch (before it when negative), e.g. to
 * shift an instant by a window without losing its microseconds.
 *
 * @throws {Error} for an instant outside the years 0000 to 9999.
 */
export function syncInstantFromMicros(micros: bigint): SyncInstant {
  let seconds = micros / MICROSECONDS_PER_SECOND;
  let fraction = micros % MICROSECONDS_PER_SECOND;
  if (fraction < 0n) {
    fraction += MICROSECONDS_PER_SECOND;
    seconds -= 1n;
  }
  // `toISOString` prints `YYYY-MM-DDTHH:MM:SS.mmmZ` for the years 0000 to 9999 (its milliseconds
  // are zero here); outside them, `toSyncInstant` refuses its expanded year.
  const wholeSeconds = new Date(Number(seconds) * 1_000).toISOString().slice(0, 19);
  return toSyncInstant(`${wholeSeconds}.${fraction.toString().padStart(6, '0')}Z`);
}
