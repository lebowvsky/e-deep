import { syncInstantMicros, toSyncInstant } from '../../common/sync/sync-instant';
import {
  MAX_ENCODED_CURSOR_LENGTH,
  SYNC_PULL_WINDOW_MICROS,
  decodeSyncCursor,
  effectiveTableCursors,
  encodeSyncCursor,
  type SyncPullCursor,
} from './sync-cursor';

const SITE_ID = '01900000-0000-7000-8000-0000000000a1';
const BUDDY_ID = '01900000-0000-7000-8000-0000000000b1';
const EVENT_ID = '01900000-0000-7000-8000-0000000000e1';

const CURSOR: SyncPullCursor = {
  phase: 'continue',
  issuedAt: toSyncInstant('2026-12-18T10:00:00.123456Z'),
  levelsAt: toSyncInstant('2026-11-01T08:00:00.000001Z'),
  tables: {
    sites: { updatedAt: toSyncInstant('2026-12-18T09:00:03.000001Z'), id: SITE_ID },
    buddies: { updatedAt: toSyncInstant('2026-12-18T09:30:00.999999Z'), id: BUDDY_ID },
    events: { updatedAt: toSyncInstant('2026-12-18T09:45:00.500000Z'), id: EVENT_ID },
    participations: null,
  },
};

/** The JSON the server writes for `CURSOR`, as a plain object to tamper with. */
function rawCursor(): Record<string, unknown> {
  return {
    v: 1,
    phase: 'continue',
    issuedAt: '2026-12-18T10:00:00.123456Z',
    levelsAt: '2026-11-01T08:00:00.000001Z',
    sites: { updatedAt: '2026-12-18T09:00:03.000001Z', id: SITE_ID },
    buddies: { updatedAt: '2026-12-18T09:30:00.999999Z', id: BUDDY_ID },
    events: { updatedAt: '2026-12-18T09:45:00.500000Z', id: EVENT_ID },
    participations: null,
  };
}

function encodeJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

/** `rawCursor()` with `key` (of the cursor or of its `sites` sub-cursor) set to `value`. */
function withTop(key: string, value: unknown): string {
  return encodeJson({ ...rawCursor(), [key]: value });
}

function withSite(key: string, value: unknown): string {
  return withTop('sites', { updatedAt: '2026-12-18T09:00:03.000001Z', id: SITE_ID, [key]: value });
}

const BASE64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * `json` encoded, then its last character changed to one that decodes to the same bytes (its
 * unused low bit set): what Node would decode silently, never what the server writes.
 */
function nonCanonical(json: string): { canonical: string; tampered: string } {
  let padded = json;
  while (Buffer.byteLength(padded) % 3 === 0) {
    padded += ' ';
  }
  const canonical = Buffer.from(padded, 'utf8').toString('base64url');
  const last = BASE64URL_ALPHABET.indexOf(canonical.at(-1) ?? '');
  const tampered = `${canonical.slice(0, -1)}${BASE64URL_ALPHABET[last ^ 1] ?? ''}`;
  return { canonical, tampered };
}

describe('sync cursor', () => {
  describe('encode / decode', () => {
    it('round-trips every field, microseconds and null sub-cursors included', () => {
      const encoded = encodeSyncCursor(CURSOR);

      expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(decodeSyncCursor(encoded)).toStrictEqual(CURSOR);
    });

    it('round-trips a `start` cursor without levels nor any table read', () => {
      const cursor: SyncPullCursor = {
        phase: 'start',
        issuedAt: toSyncInstant('1970-01-01T00:00:00.000000Z'),
        levelsAt: null,
        tables: { sites: null, buddies: null, events: null, participations: null },
      };

      expect(decodeSyncCursor(encodeSyncCursor(cursor))).toStrictEqual(cursor);
    });

    it('writes the keys in a fixed order', () => {
      const json = Buffer.from(encodeSyncCursor(CURSOR), 'base64url').toString('utf8');

      expect(Object.keys(JSON.parse(json) as object)).toEqual([
        'v',
        'phase',
        'issuedAt',
        'levelsAt',
        'sites',
        'buddies',
        'events',
        'participations',
      ]);
    });

    it('accepts the raw JSON the server writes (control of the refusals below)', () => {
      expect(decodeSyncCursor(encodeJson(rawCursor()))).toStrictEqual(CURSOR);
    });
  });

  describe('refuses anything the server would not have written', () => {
    it.each<[string, string]>([
      ['an empty string', ''],
      ['a string over the maximum length', 'A'.repeat(MAX_ENCODED_CURSOR_LENGTH + 1)],
      ['standard base64 (+ and /)', '+/+/'],
      ['padding', `${encodeJson(rawCursor())}=`],
      ['a space', ` ${encodeJson(rawCursor())}`],
      ['invalid UTF-8', Buffer.from([0x7b, 0xff, 0xfe, 0x7d]).toString('base64url')],
      ['no JSON', Buffer.from('not json', 'utf8').toString('base64url')],
      ['a JSON array', encodeJson([rawCursor()])],
      ['a JSON string', encodeJson('cursor')],
      ['JSON null', encodeJson(null)],
      ['a number', encodeJson(1)],
    ])('%s', (_case, encoded) => {
      expect(decodeSyncCursor(encoded)).toBeNull();
    });

    it('a non-canonical base64url (trailing bits set)', () => {
      const { canonical, tampered } = nonCanonical(JSON.stringify(rawCursor()));

      expect(tampered).not.toBe(canonical);
      expect(Buffer.from(tampered, 'base64url')).toEqual(Buffer.from(canonical, 'base64url'));
      expect(decodeSyncCursor(canonical)).not.toBeNull();
      expect(decodeSyncCursor(tampered)).toBeNull();
    });

    it('a cursor of exactly the maximum length is still read (then refused as no JSON)', () => {
      // The length check alone does not refuse it: the content does.
      expect(decodeSyncCursor('A'.repeat(MAX_ENCODED_CURSOR_LENGTH))).toBeNull();
      expect(encodeSyncCursor(CURSOR).length).toBeLessThanOrEqual(MAX_ENCODED_CURSOR_LENGTH);
    });

    it.each(['v', 'phase', 'issuedAt', 'levelsAt', 'sites', 'buddies', 'events', 'participations'])(
      'a missing top-level key: %s',
      (key) => {
        const raw = rawCursor();
        delete raw[key];

        expect(decodeSyncCursor(encodeJson(raw))).toBeNull();
      },
    );

    it('an extra top-level key', () => {
      expect(decodeSyncCursor(withTop('extra', null))).toBeNull();
    });

    it.each(['updatedAt', 'id'])('a missing sub-cursor key: %s', (key) => {
      const site: Record<string, unknown> = {
        updatedAt: '2026-12-18T09:00:03.000001Z',
        id: SITE_ID,
      };
      delete site[key];

      expect(decodeSyncCursor(withTop('sites', site))).toBeNull();
    });

    it('an extra sub-cursor key', () => {
      expect(decodeSyncCursor(withSite('extra', 1))).toBeNull();
    });

    it.each<[string, unknown]>([
      ['2', 2],
      ['0', 0],
      ['"1"', '1'],
      ['null', null],
    ])('v = %s', (_case, v) => {
      expect(decodeSyncCursor(withTop('v', v))).toBeNull();
    });

    it.each<[string, unknown]>([
      ['an unknown phase', 'resume'],
      ['an upper-case phase', 'START'],
      ['a number', 1],
      ['null', null],
    ])('phase: %s', (_case, phase) => {
      expect(decodeSyncCursor(withTop('phase', phase))).toBeNull();
    });

    it.each<[string, unknown]>([
      ['milliseconds only', '2026-12-18T10:00:00.123Z'],
      ['an offset', '2026-12-18T10:00:00.123456+00:00'],
      ['no fraction', '2026-12-18T10:00:00Z'],
      ['an impossible date', '2026-02-30T10:00:00.000000Z'],
      ['before 1970', '1969-12-31T23:59:59.999999Z'],
      ['a number', 1_766_052_000_000],
      ['null', null],
    ])('issuedAt: %s', (_case, issuedAt) => {
      expect(decodeSyncCursor(withTop('issuedAt', issuedAt))).toBeNull();
    });

    it.each<[string, unknown]>([
      ['milliseconds only', '2026-11-01T08:00:00.000Z'],
      ['before 1970', '1960-01-01T00:00:00.000000Z'],
      ['a number', 0],
    ])('levelsAt: %s', (_case, levelsAt) => {
      expect(decodeSyncCursor(withTop('levelsAt', levelsAt))).toBeNull();
    });

    it.each<[string, unknown]>([
      ['milliseconds only', '2026-12-18T09:00:03.000Z'],
      ['before 1970', '1969-12-31T23:59:59.999999Z'],
      ['a number', 0],
      ['null', null],
    ])('a sub-cursor updatedAt: %s', (_case, updatedAt) => {
      expect(decodeSyncCursor(withSite('updatedAt', updatedAt))).toBeNull();
    });

    it.each<[string, unknown]>([
      ['not a UUID', 'site-1'],
      ['a UUID with a suffix', `${SITE_ID}x`],
      ['SQL', "' OR 1=1 --"],
      ['a number', 1],
      ['null', null],
    ])('a sub-cursor id: %s', (_case, id) => {
      expect(decodeSyncCursor(withSite('id', id))).toBeNull();
    });

    it.each<[string, unknown]>([
      ['an array', []],
      ['a string', SITE_ID],
      ['a number', 0],
    ])('a sub-cursor that is %s', (_case, sites) => {
      expect(decodeSyncCursor(withTop('sites', sites))).toBeNull();
    });
  });

  describe('effectiveTableCursors', () => {
    it('`continue`: the sub-cursors as they are', () => {
      expect(effectiveTableCursors(CURSOR)).toBe(CURSOR.tables);
    });

    it('`start`: rewinds every non-null sub-cursor by exactly 5 000 000 µs, ids kept, null stays null', () => {
      const start: SyncPullCursor = { ...CURSOR, phase: 'start' };

      const effective = effectiveTableCursors(start);

      expect(SYNC_PULL_WINDOW_MICROS).toBe(5_000_000n);
      expect(effective).toStrictEqual({
        sites: { updatedAt: '2026-12-18T08:59:58.000001Z', id: SITE_ID },
        buddies: { updatedAt: '2026-12-18T09:29:55.999999Z', id: BUDDY_ID },
        events: { updatedAt: '2026-12-18T09:44:55.500000Z', id: EVENT_ID },
        participations: null,
      });
      for (const table of ['sites', 'buddies', 'events'] as const) {
        const before = start.tables[table];
        const after = effective[table];
        if (before === null || after === null) {
          throw new Error('Expected a sub-cursor');
        }
        expect(syncInstantMicros(before.updatedAt) - syncInstantMicros(after.updatedAt)).toBe(
          5_000_000n,
        );
      }
      // The cursor itself is untouched.
      expect(start.tables).toBe(CURSOR.tables);
    });

    it('`start` with no table read: every sub-cursor stays null', () => {
      const empty: SyncPullCursor = {
        ...CURSOR,
        phase: 'start',
        tables: { sites: null, buddies: null, events: null, participations: null },
      };

      expect(effectiveTableCursors(empty)).toStrictEqual(empty.tables);
    });

    it('`start` near the epoch: rewinds before 1970 without failing', () => {
      const early: SyncPullCursor = {
        ...CURSOR,
        phase: 'start',
        tables: {
          sites: { updatedAt: toSyncInstant('1970-01-01T00:00:01.000000Z'), id: SITE_ID },
          buddies: null,
          events: null,
          participations: null,
        },
      };

      expect(effectiveTableCursors(early).sites).toStrictEqual({
        updatedAt: '1969-12-31T23:59:56.000000Z',
        id: SITE_ID,
      });
    });
  });
});
