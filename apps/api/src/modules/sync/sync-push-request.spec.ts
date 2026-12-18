import type { ApiFieldErrors, ApiValidationErrorResponse } from '@e-deep/shared';
import { BadRequestException } from '@nestjs/common';
import { ClientOutdatedError } from '../../common/errors/domain-errors';
import {
  MAX_PUSH_BODY_DEPTH,
  MAX_PUSH_CHANGES,
  exceedsDepth,
  parseSyncPushRequest,
} from './sync-push-request';

const LAST_PULLED_AT = '2026-12-18T10:00:00.123456Z';
const SITE_ID = '01900000-0000-7000-8000-0000000000a1';
const DIVE_ID = '01900000-0000-7000-8000-0000000000b1';

/** Planted in refused values and keys: no error may echo it (D-26). */
const MARKER = 'zq-echo-marker';

const siteChange = (record: Record<string, unknown> = { id: SITE_ID }) => ({
  kind: 'site',
  record,
});

function envelope(values: Record<string, unknown> = {}): Record<string, unknown> {
  return { protocolVersion: 1, lastPulledAt: LAST_PULLED_AT, changes: [siteChange()], ...values };
}

/** The `400` body `parseSyncPushRequest` throws for `body` (fails the test on anything else). */
function refusal(body: unknown): ApiValidationErrorResponse {
  try {
    parseSyncPushRequest(body);
  } catch (error) {
    if (error instanceof BadRequestException) {
      return error.getResponse() as ApiValidationErrorResponse;
    }
    throw error;
  }
  throw new Error('Expected a 400');
}

const fieldErrorsOf = (body: unknown): ApiFieldErrors => refusal(body).fieldErrors;

describe('parseSyncPushRequest', () => {
  describe('accepted envelope', () => {
    it('returns lastPulledAt and the changes, in order, by kind', () => {
      const site = { id: SITE_ID, name: 'Revellata' };
      const dive = { event: { id: DIVE_ID } };

      expect(
        parseSyncPushRequest(
          envelope({
            changes: [
              { kind: 'dive', record: dive },
              { kind: 'site', record: site },
              { kind: 'dive-delete', id: DIVE_ID, baseUpdatedAt: LAST_PULLED_AT },
            ],
          }),
        ),
      ).toStrictEqual({
        lastPulledAt: LAST_PULLED_AT,
        changes: [
          { kind: 'dive', record: dive },
          { kind: 'site', record: site },
          { kind: 'dive-delete', fields: { id: DIVE_ID, baseUpdatedAt: LAST_PULLED_AT } },
        ],
      });
    });

    it('leaves the content of a record unchecked (validated per record by the service)', () => {
      const record = { anything: MARKER, id: 42 };

      expect(parseSyncPushRequest(envelope({ changes: [siteChange(record)] })).changes).toEqual([
        { kind: 'site', record },
      ]);
    });

    it('passes the values of a dive-delete unchecked, absent ones included', () => {
      expect(
        parseSyncPushRequest(envelope({ changes: [{ kind: 'dive-delete', id: MARKER }] })).changes,
      ).toEqual([{ kind: 'dive-delete', fields: { id: MARKER, baseUpdatedAt: undefined } }]);
    });

    it(`accepts 1 and ${String(MAX_PUSH_CHANGES)} changes`, () => {
      expect(MAX_PUSH_CHANGES).toBe(25);
      expect(parseSyncPushRequest(envelope()).changes).toHaveLength(1);
      const most = Array.from({ length: MAX_PUSH_CHANGES }, () => siteChange());
      expect(parseSyncPushRequest(envelope({ changes: most })).changes).toHaveLength(25);
    });
  });

  describe('protocolVersion (D-44)', () => {
    it.each([0, -1, 2, 99_999_999_999])(
      '%s: client-outdated, before every envelope error',
      (protocolVersion) => {
        const body = {
          protocolVersion,
          lastPulledAt: MARKER,
          changes: Array.from({ length: 26 }, () => ({ kind: MARKER })),
          [MARKER]: true,
        };

        expect(() => parseSyncPushRequest(body)).toThrow(ClientOutdatedError);
      },
    );

    it.each([
      ['absent', undefined, 'required'],
      ['null', null, 'required'],
      ['a string', '1', 'type'],
      ['a boolean', true, 'type'],
      ['not an integer', 1.5, 'integer'],
    ])('%s: 400, never client-outdated', (_case, protocolVersion, code) => {
      expect(fieldErrorsOf(envelope({ protocolVersion }))).toStrictEqual({
        protocolVersion: [code],
      });
    });

    it('a non-integer version is one 400 with the other envelope errors', () => {
      expect(fieldErrorsOf({ protocolVersion: '2', changes: [] })).toStrictEqual({
        protocolVersion: ['type'],
        lastPulledAt: ['required'],
        changes: ['too-few'],
      });
    });
  });

  describe('400 validation-failed', () => {
    it.each([null, [], 'push', 42])('a body that is no object (%p): _body type', (body) => {
      expect(refusal(body)).toStrictEqual({
        statusCode: 400,
        code: 'validation-failed',
        fieldErrors: { _body: ['type'] },
      });
    });

    it.each([
      ['absent', undefined, 'required'],
      ['null', null, 'required'],
      ['a number', 1_700_000_000_000, 'type'],
      ['milliseconds only', '2026-12-18T10:00:00.123Z', 'sync-instant'],
      ['an offset', '2026-12-18T10:00:00.123456+01:00', 'sync-instant'],
      ['no time', '2026-12-18', 'sync-instant'],
    ])('lastPulledAt %s: %s', (_case, lastPulledAt, code) => {
      expect(fieldErrorsOf(envelope({ lastPulledAt }))).toStrictEqual({ lastPulledAt: [code] });
    });

    it.each([
      ['absent', undefined, 'required'],
      ['null', null, 'required'],
      ['an object', { 0: siteChange() }, 'type'],
      ['empty', [], 'too-few'],
      ['26 changes', Array.from({ length: 26 }, () => siteChange()), 'too-many'],
    ])('changes %s: %s', (_case, changes, code) => {
      expect(fieldErrorsOf(envelope({ changes }))).toStrictEqual({ changes: [code] });
    });

    it('reads no change of an array out of bounds', () => {
      const changes = Array.from({ length: 26 }, () => ({ kind: MARKER }));

      expect(fieldErrorsOf(envelope({ changes }))).toStrictEqual({ changes: ['too-many'] });
    });

    it('keys the errors of a change by its index', () => {
      expect(
        fieldErrorsOf(
          envelope({
            changes: [
              siteChange(),
              'site',
              { record: {} },
              { kind: null },
              { kind: MARKER },
              { kind: 'SITE', record: {} },
              { kind: 'site' },
              { kind: 'dive', record: null },
              { kind: 'dive', record: [] },
              { kind: 'site', record: MARKER },
            ],
          }),
        ),
      ).toStrictEqual({
        'changes.1': ['type'],
        'changes.2.kind': ['required'],
        'changes.3.kind': ['required'],
        'changes.4.kind': ['in'],
        'changes.5.kind': ['in'],
        'changes.6.record': ['required'],
        'changes.7.record': ['required'],
        'changes.8.record': ['type'],
        'changes.9.record': ['type'],
      });
    });

    it.each([
      ['on the envelope', envelope({ [MARKER]: 1 })],
      ['on a site change', envelope({ changes: [{ ...siteChange(), [MARKER]: 1 }] })],
      ['on a dive change', envelope({ changes: [{ kind: 'dive', record: {}, id: DIVE_ID }] })],
      [
        'on a dive-delete',
        envelope({
          changes: [
            { kind: 'dive-delete', id: DIVE_ID, baseUpdatedAt: LAST_PULLED_AT, record: {} },
          ],
        }),
      ],
      [
        'beside a site record (its base belongs in the record)',
        envelope({ changes: [{ kind: 'site', record: {}, baseUpdatedAt: LAST_PULLED_AT }] }),
      ],
    ])('an unknown key %s: _unknown, without its name', (_case, body) => {
      const fieldErrors = fieldErrorsOf(body);

      expect(fieldErrors).toStrictEqual({ _unknown: ['unknown'] });
      expect(JSON.stringify(fieldErrors)).not.toContain(MARKER);
    });

    it('reports every envelope error at once, echoing no value nor key', () => {
      const error = refusal({
        lastPulledAt: MARKER,
        changes: [{ kind: MARKER }, { kind: 'site', record: MARKER }, siteChange()],
        [MARKER]: MARKER,
      });

      expect(error).toStrictEqual({
        statusCode: 400,
        code: 'validation-failed',
        fieldErrors: {
          protocolVersion: ['required'],
          lastPulledAt: ['sync-instant'],
          'changes.0.kind': ['in'],
          'changes.1.record': ['type'],
          _unknown: ['unknown'],
        },
      });
      expect(JSON.stringify(error)).not.toContain(MARKER);
    });
  });

  describe('depth of the body', () => {
    /** `value` wrapped in `levels` objects (`{ [MARKER]: … }`), built without recursion. */
    function nested(levels: number, value: unknown = MARKER): unknown {
      let wrapped = value;
      for (let level = 0; level < levels; level += 1) {
        wrapped = { [MARKER]: wrapped };
      }
      return wrapped;
    }

    /** A site record nested `depth` levels deep in all: body, changes, change, record, then more. */
    const recordWithDepth = (depth: number) => ({ id: SITE_ID, extra: nested(depth - 4) });

    it('leaves 10 levels of margin above the deepest legitimate path (6)', () => {
      expect(MAX_PUSH_BODY_DEPTH).toBe(16);
      const legit = envelope({
        changes: [{ kind: 'dive', record: { buddies: [{ id: DIVE_ID }], site: { details: {} } } }],
      });
      expect(exceedsDepth(legit, 6)).toBe(false);
      expect(exceedsDepth(legit, 5)).toBe(true);
    });

    it(`accepts a body ${String(MAX_PUSH_BODY_DEPTH)} levels deep (the record is checked later)`, () => {
      const record = recordWithDepth(MAX_PUSH_BODY_DEPTH);

      expect(parseSyncPushRequest(envelope({ changes: [siteChange(record)] })).changes).toEqual([
        { kind: 'site', record },
      ]);
    });

    it('refuses one level more alone, with _body too-deep, echoing nothing', () => {
      const error = refusal(
        envelope({
          lastPulledAt: MARKER,
          changes: [siteChange(recordWithDepth(MAX_PUSH_BODY_DEPTH + 1))],
        }),
      );

      expect(error).toStrictEqual({
        statusCode: 400,
        code: 'validation-failed',
        fieldErrors: { _body: ['too-deep'] },
      });
      expect(JSON.stringify(error)).not.toContain(MARKER);
    });

    it('refuses 100 000 levels without overflowing the stack', () => {
      const body = envelope({ changes: [siteChange({ id: SITE_ID, extra: nested(100_000) })] });

      expect(fieldErrorsOf(body)).toStrictEqual({ _body: ['too-deep'] });
    });

    it('counts arrays as levels', () => {
      let arrays: unknown = MARKER;
      for (let level = 0; level < MAX_PUSH_BODY_DEPTH - 4; level += 1) {
        arrays = [arrays];
      }
      expect(() =>
        parseSyncPushRequest(envelope({ changes: [siteChange({ arrays })] })),
      ).not.toThrow();
      expect(
        fieldErrorsOf(envelope({ changes: [siteChange({ arrays: [arrays] })] })),
      ).toStrictEqual({ _body: ['too-deep'] });
    });

    it('anywhere in the body, an unknown top-level key included', () => {
      expect(fieldErrorsOf(envelope({ [MARKER]: nested(MAX_PUSH_BODY_DEPTH) }))).toStrictEqual({
        _body: ['too-deep'],
      });
    });

    it('comes after the version: 409 client-outdated on a too deep body', () => {
      expect(() =>
        parseSyncPushRequest(envelope({ protocolVersion: 2, changes: [nested(100_000)] })),
      ).toThrow(ClientOutdatedError);
    });

    it('exceedsDepth: scalars are level 0, an empty container level 1', () => {
      expect(exceedsDepth(MARKER, 0)).toBe(false);
      expect(exceedsDepth(null, 0)).toBe(false);
      expect(exceedsDepth({}, 0)).toBe(true);
      expect(exceedsDepth({}, 1)).toBe(false);
      expect(exceedsDepth([[]], 1)).toBe(true);
      expect(exceedsDepth([[]], 2)).toBe(false);
    });
  });
});
