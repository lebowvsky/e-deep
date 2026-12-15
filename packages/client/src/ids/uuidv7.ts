// UUIDv7 (RFC 9562, §5.7), drawn by the client for what it creates (D22, D49): ordered in time,
// so that the indexes stay compact, and drawable offline.

/**
 * Fills `bytes` with cryptographically strong random values and returns them, synchronously: the
 * signature of `crypto.getRandomValues` and of `expo-crypto`'s. Returning the array (not `void`)
 * keeps an async source from compiling: its bytes would still be zero when the id is built.
 */
export type FillRandom = (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>;

/** Largest Unix time in milliseconds the 48-bit field holds (year 10889). */
const MAX_UNIX_TS_MS = 2 ** 48 - 1;

const TIMESTAMP_BYTES = 6;
const UUID_BYTES = 16;

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/**
 * A UUIDv7 for the instant `now` (Unix epoch, milliseconds): the 48-bit timestamp, the version
 * (7), the variant (`10`) and 74 random bits taken from `fillRandom`.
 *
 * Stateless: two ids of the same millisecond are not ordered between them (the RFC's optional
 * counter is not used); ids of distinct milliseconds are. A `now` the field cannot hold throws a
 * `RangeError` rather than give a wrong id.
 */
export function uuidv7(now: number, fillRandom: FillRandom): string {
  if (!Number.isInteger(now) || now < 0 || now > MAX_UNIX_TS_MS) {
    throw new RangeError(
      'uuidv7: the time must be a whole number of milliseconds between 1970 and 2^48 - 1',
    );
  }

  const bytes = new Uint8Array(UUID_BYTES);
  let time = now;
  for (let index = TIMESTAMP_BYTES - 1; index >= 0; index -= 1) {
    bytes[index] = time % 256;
    time = Math.floor(time / 256);
  }

  fillRandom(bytes.subarray(TIMESTAMP_BYTES));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70; // version 7
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80; // variant 10

  const text = hex(bytes);
  return [
    text.slice(0, 8),
    text.slice(8, 12),
    text.slice(12, 16),
    text.slice(16, 20),
    text.slice(20),
  ].join('-');
}
