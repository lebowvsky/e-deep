/**
 * Canonical spelling of a UUID: lowercase, as PostgreSQL returns it. Clients may send uppercase
 * ids; every comparison, set, sort or lock key on ids goes through this form.
 */
export function normalizeUuid(id: string): string {
  return id.toLowerCase();
}

/** Whether two UUIDs are the same, whatever their case. */
export function isSameUuid(left: string, right: string): boolean {
  return normalizeUuid(left) === normalizeUuid(right);
}

/**
 * A set of UUIDs in canonical form: normalised, deduplicated, sorted. Sorted ids also give the
 * order in which rows are locked, so that two transactions on the same rows cannot deadlock.
 */
export function canonicalUuids(ids: readonly string[]): string[] {
  return [...new Set(ids.map(normalizeUuid))].sort();
}

/** RFC 9562: version nibble `7`, variant bits `10` (`8`, `9`, `a` or `b`), any case. */
const UUID_V7_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Whether `id` is a UUIDv7 (D-45 amended): the sync push requires one for an id the client
 * creates, and accepts any version for an id the server already knows.
 */
export function isUuidV7(id: string): boolean {
  return UUID_V7_PATTERN.test(id);
}
