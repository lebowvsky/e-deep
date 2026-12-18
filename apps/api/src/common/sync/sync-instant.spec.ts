import {
  compareSyncInstants,
  isSyncInstant,
  syncInstantMicros,
  toSyncInstant,
} from './sync-instant';

describe('SyncInstant', () => {
  describe('isSyncInstant', () => {
    it.each([
      ['the Unix epoch', '1970-01-01T00:00:00.000000Z'],
      ['a year below 100 (not read as 19xx)', '0099-12-31T23:59:59.999999Z'],
      ['the end of a 30-day month', '2026-04-30T12:00:00.000000Z'],
      ['February 29 of a leap year', '2028-02-29T00:00:00.000000Z'],
      ['the last microsecond of a day', '2026-12-31T23:59:59.999999Z'],
      ['what the pull cursor emits', '2026-11-08T12:34:56.123456Z'],
    ])('accepts %s', (_case, value) => {
      expect(isSyncInstant(value)).toBe(true);
    });

    it.each([
      ['millisecond precision', '2026-11-08T12:34:56.123Z'],
      ['seven fractional digits', '2026-11-08T12:34:56.1234567Z'],
      ['no fractional part', '2026-11-08T12:34:56Z'],
      ['an offset instead of Z', '2026-11-08T12:34:56.123456+00:00'],
      ['no Z', '2026-11-08T12:34:56.123456'],
      ['a lowercase t', '2026-11-08t12:34:56.123456Z'],
      ['a lowercase z', '2026-11-08T12:34:56.123456z'],
      ['a space instead of T', '2026-11-08 12:34:56.123456Z'],
      ['February 30', '2026-02-30T00:00:00.000000Z'],
      ['February 29 of a non-leap year', '2026-02-29T00:00:00.000000Z'],
      ['April 31', '2026-04-31T00:00:00.000000Z'],
      ['month 13', '2026-13-01T00:00:00.000000Z'],
      ['month 0', '2026-00-01T00:00:00.000000Z'],
      ['day 0', '2026-01-00T00:00:00.000000Z'],
      ['a leap second (second 60)', '2026-12-31T23:59:60.000000Z'],
      ['hour 24', '2026-11-08T24:00:00.000000Z'],
      ['minute 60', '2026-11-08T12:60:00.000000Z'],
      ['leading junk', ' 2026-11-08T12:34:56.123456Z'],
      ['trailing junk', '2026-11-08T12:34:56.123456Z '],
      ['a trailing newline', '2026-11-08T12:34:56.123456Z\n'],
      ['a five-digit year', '12026-11-08T12:34:56.123456Z'],
      ['the empty string', ''],
    ])('refuses %s', (_case, value) => {
      expect(isSyncInstant(value)).toBe(false);
    });
  });

  describe('toSyncInstant', () => {
    it('brands a well-formed instant as is', () => {
      const value = '2026-11-08T12:34:56.123456Z';

      expect(toSyncInstant(value)).toBe(value);
    });

    it('refuses anything else with a message that never quotes the value', () => {
      const marker = '2026-02-30T00:00:00.000000Z-zq-marker';

      expect(() => toSyncInstant(marker)).toThrow('Invalid sync instant');
      let message = '';
      try {
        toSyncInstant(marker);
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message).not.toContain('zq-marker');
      expect(message).not.toContain('2026');
    });
  });

  describe('syncInstantMicros', () => {
    it('counts the microseconds since the Unix epoch', () => {
      expect(syncInstantMicros(toSyncInstant('1970-01-01T00:00:00.000000Z'))).toBe(0n);
      // 2026-01-01T00:00:00Z is 1 767 225 600 s after the epoch.
      expect(syncInstantMicros(toSyncInstant('2026-01-01T00:00:00.000001Z'))).toBe(
        1_767_225_600_000_001n,
      );
      expect(syncInstantMicros(toSyncInstant('2026-01-01T00:00:01.234567Z'))).toBe(
        1_767_225_601_234_567n,
      );
    });

    it('is negative before the epoch, years below 100 included', () => {
      expect(syncInstantMicros(toSyncInstant('1969-12-31T23:59:59.999999Z'))).toBe(-1n);
      // Year 99, not 1999: far before the epoch.
      expect(syncInstantMicros(toSyncInstant('0099-12-31T23:59:59.999999Z'))).toBeLessThan(
        syncInstantMicros(toSyncInstant('1000-01-01T00:00:00.000000Z')),
      );
    });

    it('fails loudly on a bypassed brand', () => {
      expect(() => syncInstantMicros('nope' as ReturnType<typeof toSyncInstant>)).toThrow(
        'Invalid sync instant',
      );
    });
  });

  describe('compareSyncInstants', () => {
    const earlier = toSyncInstant('2026-11-08T12:00:00.123455Z');
    const later = toSyncInstant('2026-11-08T12:00:00.123456Z');

    it('orders two instants within the same millisecond', () => {
      expect(compareSyncInstants(earlier, later)).toBe(-1);
      expect(compareSyncInstants(later, earlier)).toBe(1);
      expect(compareSyncInstants(later, toSyncInstant('2026-11-08T12:00:00.123456Z'))).toBe(0);
    });

    it('orders across days, months and years', () => {
      const lastOfDay = toSyncInstant('2026-11-08T23:59:59.999999Z');
      const nextDay = toSyncInstant('2026-11-09T00:00:00.000000Z');
      const nextYear = toSyncInstant('2027-01-01T00:00:00.000000Z');

      expect(compareSyncInstants(lastOfDay, nextDay)).toBe(-1);
      expect(compareSyncInstants(nextDay, lastOfDay)).toBe(1);
      expect(compareSyncInstants(nextYear, lastOfDay)).toBe(1);
      expect(compareSyncInstants(toSyncInstant('0099-12-31T23:59:59.999999Z'), lastOfDay)).toBe(-1);
    });
  });
});
