import { describe, expect, it } from 'vitest';
import { isSyncPushResponse, isSyncPushResult, isSyncRecord } from './syncPushContract';
import {
  T2,
  siteTombstone,
  syncEvent,
  syncParticipation,
  syncPushAnswer,
  syncSite,
  tombstone,
} from '../testing/sync/syncFixtures';

describe('isSyncPushResponse', () => {
  it('accepts every kind of result', () => {
    expect(
      isSyncPushResponse(
        syncPushAnswer([
          { status: 'applied', id: 's1', updatedAt: T2 },
          {
            status: 'rejected',
            id: 'e1',
            reason: 'conflict',
            current: {
              kind: 'dive',
              event: syncEvent('e1', 's1'),
              participation: syncParticipation('p1', 'e1'),
            },
          },
          { status: 'rejected', id: 'e2', reason: 'stale-restore', current: null },
          {
            status: 'rejected',
            id: 's2',
            reason: 'merged',
            current: { kind: 'site', row: siteTombstone('s2', 's1') },
          },
          { status: 'invalid', id: null, fieldErrors: { 'changes.4.record.name': ['required'] } },
          { status: 'failed', id: 'e3', code: 'invalid-reference' },
        ]),
      ),
    ).toBe(true);
  });

  it.each([
    ['an unknown status', { status: 'done', id: 's1' }],
    ['an applied result without its instant', { status: 'applied', id: 's1', updatedAt: 'now' }],
    ['an unknown reject reason', { status: 'rejected', id: 's1', reason: 'gone', current: null }],
    [
      'a current of another shape',
      { status: 'rejected', id: 's1', reason: 'conflict', current: { kind: 'buddy', row: {} } },
    ],
    [
      'a dive current with a broken participation',
      {
        status: 'rejected',
        id: 'e1',
        reason: 'conflict',
        current: { kind: 'dive', event: tombstone('e1'), participation: syncSite('p1') },
      },
    ],
    [
      'field errors that are not lists',
      { status: 'invalid', id: 's1', fieldErrors: { name: 'x' } },
    ],
    ['an unknown failure code', { status: 'failed', id: 's1', code: 'teapot' }],
  ])('refuses %s', (_label, result) => {
    expect(isSyncPushResult(result)).toBe(false);
    expect(isSyncPushResponse({ results: [result], serverTime: T2 })).toBe(false);
  });

  it('refuses an answer without a server time', () => {
    expect(isSyncPushResponse({ results: [] })).toBe(false);
  });
});

describe('isSyncPushResult, in depth', () => {
  it.each([
    ['applied', { status: 'applied', id: 's1', updatedAt: T2 }],
    [
      'a conflict on a live site',
      {
        status: 'rejected',
        id: 's1',
        reason: 'conflict',
        current: { kind: 'site', row: syncSite('s1') },
      },
    ],
    [
      'a stale-restore on a deleted dive',
      {
        status: 'rejected',
        id: 'e1',
        reason: 'stale-restore',
        current: { kind: 'dive', event: tombstone('e1'), participation: tombstone('p1') },
      },
    ],
    [
      'a conflict on a live event whose participation is deleted',
      {
        status: 'rejected',
        id: 'e1',
        reason: 'conflict',
        current: { kind: 'dive', event: syncEvent('e1', 's1'), participation: tombstone('p1') },
      },
    ],
    [
      'a merged site',
      {
        status: 'rejected',
        id: 's1',
        reason: 'merged',
        current: { kind: 'site', row: siteTombstone('s1', 's2') },
      },
    ],
    ['an invalid change with its id', { status: 'invalid', id: 's1', fieldErrors: {} }],
    ['a failure', { status: 'failed', id: 's1', code: 'unsupported-contract-value' }],
  ])('accepts %s', (_label, result) => {
    expect(isSyncPushResult(result)).toBe(true);
  });

  it.each([
    ['not an object', 'applied'],
    ['null', null],
    ['an applied result without id', { status: 'applied', updatedAt: T2 }],
    [
      'an applied result with an instant in milliseconds',
      { status: 'applied', id: 's1', updatedAt: '2026-12-02T10:00:00.000Z' },
    ],
    ['a rejected result without id', { status: 'rejected', reason: 'conflict', current: null }],
    ['a rejected result without current', { status: 'rejected', id: 's1', reason: 'conflict' }],
    [
      'a site current whose tombstone lacks mergedIntoId',
      {
        status: 'rejected',
        id: 's1',
        reason: 'merged',
        current: { kind: 'site', row: tombstone('s1') },
      },
    ],
    [
      'a dive current without its participation',
      {
        status: 'rejected',
        id: 'e1',
        reason: 'conflict',
        current: { kind: 'dive', event: syncEvent('e1', 's1') },
      },
    ],
    ['an invalid result with a numeric id', { status: 'invalid', id: 1, fieldErrors: {} }],
    ['an invalid result without field errors', { status: 'invalid', id: null }],
    ['field errors holding numbers', { status: 'invalid', id: null, fieldErrors: { name: [1] } }],
    ['a failure without code', { status: 'failed', id: 's1' }],
    ['a failure without id', { status: 'failed', code: 'not-found' }],
  ])('refuses %s', (_label, result) => {
    expect(isSyncPushResult(result)).toBe(false);
  });
});

describe('isSyncRecord', () => {
  it('refuses a record of an unknown kind or without its rows', () => {
    expect(isSyncRecord({ kind: 'buddy', row: syncSite('b1') })).toBe(false);
    expect(isSyncRecord({ kind: 'site' })).toBe(false);
    expect(isSyncRecord(null)).toBe(false);
  });
});

describe('isSyncPushResponse, in depth', () => {
  it('accepts an answer without results', () => {
    expect(isSyncPushResponse({ results: [], serverTime: T2 })).toBe(true);
  });

  it.each([
    ['results that are not a list', { results: {}, serverTime: T2 }],
    ['a server time that is not a sync instant', { results: [], serverTime: '2026-12-02' }],
    [
      'one broken result among good ones',
      { results: [{ status: 'applied', id: 's1', updatedAt: T2 }, {}], serverTime: T2 },
    ],
    ['not an object', [] as unknown],
  ])('refuses %s', (_label, response) => {
    expect(isSyncPushResponse(response)).toBe(false);
  });
});
