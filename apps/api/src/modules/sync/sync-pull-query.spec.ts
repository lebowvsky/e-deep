import type { ApiValidationErrorResponse } from '@e-deep/shared';
import { BadRequestException } from '@nestjs/common';
import { ClientOutdatedError } from '../../common/errors/domain-errors';
import { toSyncInstant } from '../../common/sync/sync-instant';
import { encodeSyncCursor, type SyncPullCursor } from './sync-cursor';
import { SYNC_PROTOCOL_VERSION, parseSyncPullQuery } from './sync-pull-query';

const CURSOR: SyncPullCursor = {
  phase: 'start',
  issuedAt: toSyncInstant('2026-12-18T10:00:00.123456Z'),
  levelsAt: null,
  tables: {
    sites: {
      updatedAt: toSyncInstant('2026-12-18T09:00:00.000001Z'),
      id: '01900000-0000-7000-8000-0000000000a1',
    },
    buddies: null,
    events: null,
    participations: null,
  },
};

/** Planted in refused values: no error may echo it (D-26). */
const MARKER = 'zq-echo-marker';

/** The `400` body `parseSyncPullQuery` throws for `query` (fails the test on anything else). */
function refusal(query: Record<string, unknown>): ApiValidationErrorResponse {
  try {
    parseSyncPullQuery(query);
  } catch (error) {
    if (error instanceof BadRequestException) {
      return error.getResponse() as ApiValidationErrorResponse;
    }
    throw error;
  }
  throw new Error('Expected a 400');
}

const fieldErrorsOf = (query: Record<string, unknown>) => refusal(query).fieldErrors;

describe('parseSyncPullQuery', () => {
  it('speaks version 1', () => {
    expect(SYNC_PROTOCOL_VERSION).toBe(1);
  });

  it('v=1 alone: no cursor, the default limit of 500', () => {
    expect(parseSyncPullQuery({ v: '1' })).toStrictEqual({ cursor: null, limit: 500 });
  });

  it('decodes the cursor and reads the limit', () => {
    expect(
      parseSyncPullQuery({ v: '1', cursor: encodeSyncCursor(CURSOR), limit: '25' }),
    ).toStrictEqual({ cursor: CURSOR, limit: 25 });
  });

  it.each(['1', '1000'])('accepts limit=%s', (limit) => {
    expect(parseSyncPullQuery({ v: '1', limit }).limit).toBe(Number(limit));
  });

  describe('v', () => {
    it('absent: 400 v required', () => {
      expect(refusal({})).toStrictEqual({
        statusCode: 400,
        code: 'validation-failed',
        fieldErrors: { v: ['required'] },
      });
    });

    it.each(['1.0', '1e0', ' 1', '1 ', '0x1', '+1', '', 'one'])(
      'not an integer (%j): 400 v integer',
      (v) => {
        expect(fieldErrorsOf({ v })).toStrictEqual({ v: ['integer'] });
      },
    );

    it('repeated (an array): 400 v type', () => {
      expect(fieldErrorsOf({ v: ['1', '1'] })).toStrictEqual({ v: ['type'] });
    });

    it('an object (`v[a]=1` with a nested parser): 400 v type', () => {
      expect(fieldErrorsOf({ v: { a: '1' } })).toStrictEqual({ v: ['type'] });
    });

    it.each(['2', '0', '-1', '99999999999999999999', '9'.repeat(400)])(
      'another integer (%s): 409 client-outdated',
      (v) => {
        expect(() => parseSyncPullQuery({ v })).toThrow(ClientOutdatedError);
      },
    );

    it('`01` spells the integer 1: accepted', () => {
      expect(parseSyncPullQuery({ v: '01' })).toStrictEqual({ cursor: null, limit: 500 });
    });

    it('409 client-outdated takes precedence over every other error', () => {
      expect(() =>
        parseSyncPullQuery({
          v: '2',
          cursor: 'not a cursor',
          limit: '0',
          [MARKER]: 'x',
        }),
      ).toThrow(ClientOutdatedError);
    });

    it('a non-integer v does not hide the other errors (aggregated)', () => {
      expect(fieldErrorsOf({ v: '1.0', limit: '0' })).toStrictEqual({
        v: ['integer'],
        limit: ['min'],
      });
    });
  });

  describe('limit', () => {
    it.each<[string, string]>([
      ['0', 'min'],
      ['-1', 'min'],
      ['1001', 'max'],
      ['99999999999999999999', 'max'],
      ['1.5', 'integer'],
      ['10e2', 'integer'],
      ['', 'integer'],
      [MARKER, 'integer'],
    ])('%j: 400 limit %s, no clamping', (limit, code) => {
      expect(fieldErrorsOf({ v: '1', limit })).toStrictEqual({ limit: [code] });
    });

    it('repeated: 400 limit type', () => {
      expect(fieldErrorsOf({ v: '1', limit: ['10', '20'] })).toStrictEqual({ limit: ['type'] });
    });
  });

  describe('cursor', () => {
    it.each<[string, string]>([
      ['empty', ''],
      ['not base64url', `${MARKER}!`],
      ['not JSON', Buffer.from(MARKER).toString('base64url')],
    ])('%s: 400 cursor malformed', (_case, cursor) => {
      expect(fieldErrorsOf({ v: '1', cursor })).toStrictEqual({ cursor: ['malformed'] });
    });

    it('repeated: 400 cursor type', () => {
      const encoded = encodeSyncCursor(CURSOR);

      expect(fieldErrorsOf({ v: '1', cursor: [encoded, encoded] })).toStrictEqual({
        cursor: ['type'],
      });
    });
  });

  it('an unknown parameter: 400 under `_unknown`, its name never echoed', () => {
    expect(fieldErrorsOf({ v: '1', [MARKER]: '1' })).toStrictEqual({ _unknown: ['unknown'] });
  });

  it('aggregates every error in one response, echoing no value', () => {
    const body = refusal({
      cursor: Buffer.from(`{"${MARKER}":1}`).toString('base64url'),
      limit: `${MARKER}`,
      [MARKER]: MARKER,
    });

    expect(body).toStrictEqual({
      statusCode: 400,
      code: 'validation-failed',
      fieldErrors: {
        v: ['required'],
        cursor: ['malformed'],
        limit: ['integer'],
        _unknown: ['unknown'],
      },
    });
    expect(JSON.stringify(body)).not.toContain(MARKER);
  });
});
