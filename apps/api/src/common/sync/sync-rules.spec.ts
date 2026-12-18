import { FullSyncRequiredError } from '../errors/domain-errors';
import { toSyncInstant } from './sync-instant';
import {
  assertInstantWithinPurgeHorizon,
  assertWithinPurgeHorizon,
  isStaleRestore,
  purgeHorizonStart,
  tombstoneToWrite,
} from './sync-rules';

const NOW = new Date('2026-11-08T12:00:00.000Z');
const DAY = 86_400_000;

describe('purge horizon', () => {
  it('starts horizonDays before now', () => {
    expect(purgeHorizonStart(NOW, 90)).toEqual(new Date(NOW.getTime() - 90 * DAY));
  });

  it('accepts a last pull within the horizon, boundary included', () => {
    expect(() => assertWithinPurgeHorizon(new Date(NOW.getTime() - DAY), NOW, 90)).not.toThrow();
    expect(() => assertWithinPurgeHorizon(purgeHorizonStart(NOW, 90), NOW, 90)).not.toThrow();
  });

  it('requires a full sync when the last pull is older than the horizon', () => {
    const lastPulledAt = new Date(purgeHorizonStart(NOW, 90).getTime() - 1);
    expect(() => assertWithinPurgeHorizon(lastPulledAt, NOW, 90)).toThrow(FullSyncRequiredError);
  });
});

describe('assertInstantWithinPurgeHorizon (µs)', () => {
  // Server time with sub-millisecond digits: the horizon is at the millisecond of now.
  const serverTime = toSyncInstant('2026-11-08T12:00:00.000500Z');
  const horizon = toSyncInstant('2026-08-10T12:00:00.000000Z');

  it('accepts an instant on the horizon or after it', () => {
    expect(() => assertInstantWithinPurgeHorizon(horizon, serverTime, 90)).not.toThrow();
    expect(() =>
      assertInstantWithinPurgeHorizon(toSyncInstant('2026-08-10T12:00:00.000001Z'), serverTime, 90),
    ).not.toThrow();
    expect(() => assertInstantWithinPurgeHorizon(serverTime, serverTime, 90)).not.toThrow();
  });

  it('requires a full sync one microsecond before the horizon', () => {
    expect(() =>
      assertInstantWithinPurgeHorizon(toSyncInstant('2026-08-10T11:59:59.999999Z'), serverTime, 90),
    ).toThrow(FullSyncRequiredError);
  });

  it('follows the configured number of days', () => {
    const instant = toSyncInstant('2026-10-09T12:00:00.000000Z');
    expect(() => assertInstantWithinPurgeHorizon(instant, serverTime, 30)).not.toThrow();
    expect(() => assertInstantWithinPurgeHorizon(instant, serverTime, 29)).toThrow(
      FullSyncRequiredError,
    );
  });
});

describe('isStaleRestore', () => {
  const tombstonedAt = new Date('2026-11-01T10:00:00.000Z');
  const updatedAt = toSyncInstant('2026-11-01T10:00:00.000500Z');
  const tombstone = { updatedAt, deletedAt: tombstonedAt };
  const alive = { deleted: false };

  it('rejects reviving a tombstone the client has not seen', () => {
    // Same millisecond as the tombstone, one microsecond earlier (D-41).
    const baseUpdatedAt = toSyncInstant('2026-11-01T10:00:00.000499Z');
    expect(isStaleRestore(tombstone, { ...alive, baseUpdatedAt })).toBe(true);
    expect(isStaleRestore(tombstone, { ...alive, baseUpdatedAt: null })).toBe(true);
  });

  it('accepts a restoration based on the tombstone itself', () => {
    expect(isStaleRestore(tombstone, { ...alive, baseUpdatedAt: updatedAt })).toBe(false);
  });

  it('ignores live server rows and deletions', () => {
    expect(isStaleRestore({ updatedAt, deletedAt: null }, { ...alive, baseUpdatedAt: null })).toBe(
      false,
    );
    expect(isStaleRestore(tombstone, { baseUpdatedAt: null, deleted: true })).toBe(false);
  });
});

describe('tombstoneToWrite (D-42)', () => {
  const now = new Date('2026-11-08T12:00:00.000Z');
  const tombstonedAt = new Date('2026-11-01T10:00:00.000Z');
  const live = { deletedAt: null };
  const tombstone = { deletedAt: tombstonedAt };

  it('clears the column on a live write, whatever the row', () => {
    expect(tombstoneToWrite(null, false, now)).toEqual({ deletedAt: null });
    expect(tombstoneToWrite(live, false, now)).toEqual({ deletedAt: null });
    expect(tombstoneToWrite(tombstone, false, now)).toEqual({ deletedAt: null });
  });

  it("gives the server's now to a row the write deletes, live or absent", () => {
    expect(tombstoneToWrite(live, true, now)).toEqual({ deletedAt: now });
    expect(tombstoneToWrite(null, true, now)).toEqual({ deletedAt: now });
  });

  it('leaves an already deleted row its own instant (no key at all)', () => {
    const written = tombstoneToWrite(tombstone, true, now);

    expect(written).toEqual({});
    expect('deletedAt' in written).toBe(false);
  });
});
