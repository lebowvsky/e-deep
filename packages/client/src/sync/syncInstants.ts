// The instants the client compares or sends as a base (D-40): text in the same format, whose order
// is the order of time.
import type { SyncInstant } from '@e-deep/shared';

/**
 * The `updatedAt` of a row created on the device, until the server gives one: earlier than any of
 * the server's. Never the base of a write; as the base of a `dive-delete`, it asks the server what
 * it holds of a dive the device cannot tell it has (`recordDiveDelete`).
 */
export const NEVER_SERVED: SyncInstant = '1970-01-01T00:00:00.000000Z';

/** The base of a dive is the latest instant of its two rows (D-41). */
export const latestInstant = (left: SyncInstant, right: SyncInstant): SyncInstant =>
  left > right ? left : right;
