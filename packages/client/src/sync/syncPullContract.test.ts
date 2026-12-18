import { describe, expect, it } from 'vitest';
import {
  isSyncInstant,
  isSyncLevel,
  isSyncPullResponse,
  isSyncSiteTombstone,
  isSyncTombstone,
} from './syncPullContract';
import {
  T2,
  siteTombstone,
  syncBuddy,
  syncEvent,
  syncLevel,
  syncPage,
  syncParticipation,
  syncSite,
  tombstone,
} from '../testing/sync/syncFixtures';

/** A page with a row of every kind, live and dead, and the levels. */
const fullPage = syncPage({
  sites: [
    syncSite('s1', { latitude: 43.2, longitude: 5.3, type: 'epave', createdVia: 'full' }),
    siteTombstone('s2', 's1'),
    siteTombstone('s3'),
  ],
  buddies: [syncBuddy('b1', { certificationLevelId: 'n1' }), tombstone('b2')],
  events: [syncEvent('e1', 's1'), tombstone('e2')],
  participations: [
    syncParticipation('p1', 'e1', {
      buddyIds: ['b1'],
      observations: [
        { label: 'Mérou', count: 2 },
        { label: 'Poulpe', count: null },
      ],
    }),
    tombstone('p2'),
  ],
  levels: [syncLevel('n1'), syncLevel('n2', { isActive: false })],
  hasMore: true,
});

/** `fullPage` with `table` holding only `row`. */
const pageWith = (table: 'sites' | 'buddies' | 'events' | 'participations', row: unknown) => ({
  ...fullPage,
  [table]: [row],
});

/** `record` without `key`. */
function without(record: object, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
}

describe('isSyncInstant', () => {
  it.each(['2026-12-01T10:00:00.000001Z', '1999-01-31T23:59:59.999999Z'])('accepts %s', (value) => {
    expect(isSyncInstant(value)).toBe(true);
  });

  it.each([
    ['milliseconds', '2026-12-01T10:00:00.000Z'],
    ['no fraction', '2026-12-01T10:00:00Z'],
    ['an offset', '2026-12-01T10:00:00.000001+01:00'],
    ['seven digits', '2026-12-01T10:00:00.0000001Z'],
    ['a number', 1_764_583_200_000],
    ['null', null],
  ])('refuses %s', (_label, value) => {
    expect(isSyncInstant(value)).toBe(false);
  });
});

describe('isSyncPullResponse', () => {
  it('accepts a valid page', () => {
    expect(isSyncPullResponse(fullPage)).toBe(true);
    expect(isSyncPullResponse(syncPage())).toBe(true);
  });

  it.each(['sites', 'buddies', 'events', 'participations', 'levels', 'nextCursor', 'hasMore'])(
    'refuses a page without %s',
    (key) => {
      expect(isSyncPullResponse(without(fullPage, key))).toBe(false);
    },
  );

  it('refuses a server time that is not a sync instant', () => {
    expect(isSyncPullResponse({ ...fullPage, serverTime: '2026-12-03T10:00:00.000Z' })).toBe(false);
  });

  it.each([
    ['sites', without(syncSite('s1'), 'createdVia')],
    ['sites', without(syncSite('s1'), 'accessNotes')],
    ['sites', syncSite('s1', { latitude: 43.2 })],
    ['buddies', without(syncBuddy('b1'), 'lastName')],
    ['events', without(syncEvent('e1', 's1'), 'utcOffsetMinutes')],
    ['participations', without(syncParticipation('p1', 'e1'), 'buddyIds')],
    ['participations', { ...syncParticipation('p1', 'e1'), observations: [{ label: 'Mérou' }] }],
  ] as const)('refuses a live row of %s with a missing field', (table, row) => {
    expect(isSyncPullResponse(pageWith(table, row))).toBe(false);
  });

  it.each([
    ['sites', syncSite('s1', { updatedAt: '2026-12-01T10:00:00.000Z' })],
    ['buddies', syncBuddy('b1', { updatedAt: '2026-12-01T10:00:00Z' })],
    ['events', { id: 'e1', updatedAt: T2, deletedAt: '2026-12-02' }],
    ['participations', without(syncParticipation('p1', 'e1'), 'updatedAt')],
  ] as const)('refuses a row of %s whose instant is not a sync instant', (table, row) => {
    expect(isSyncPullResponse(pageWith(table, row))).toBe(false);
  });

  it('refuses a live row whose deletedAt is neither null nor an instant', () => {
    expect(isSyncPullResponse(pageWith('buddies', { ...syncBuddy('b1'), deletedAt: 'yes' }))).toBe(
      false,
    );
    expect(
      isSyncPullResponse(pageWith('events', without(syncEvent('e1', 's1'), 'deletedAt'))),
    ).toBe(false);
  });

  it('refuses a deleted site row that does not say whether it was merged', () => {
    expect(
      isSyncPullResponse(pageWith('sites', without(siteTombstone('s1'), 'mergedIntoId'))),
    ).toBe(false);
    // A whole site with a deletion date is a tombstone without `mergedIntoId`: refused too.
    expect(isSyncPullResponse(pageWith('sites', { ...syncSite('s1'), deletedAt: T2 }))).toBe(false);
    expect(isSyncPullResponse(pageWith('sites', siteTombstone('s1', null)))).toBe(true);
  });

  it('reads a row with a deletion date as a tombstone, whatever else it carries', () => {
    // Only `id` of a tombstone is used (applyPage): extra fields are never stored.
    expect(isSyncPullResponse(pageWith('buddies', { ...syncBuddy('b1'), deletedAt: T2 }))).toBe(
      true,
    );
    expect(isSyncPullResponse(pageWith('participations', { ...tombstone('p1'), notes: 'x' }))).toBe(
      true,
    );
  });

  it.each([
    ['an object', { n1: syncLevel('n1') }],
    ['a level without rank', [without(syncLevel('n1'), 'rank')]],
    ['a level whose isActive is a string', [{ ...syncLevel('n1'), isActive: 'true' }]],
    ['undefined', undefined],
  ])('refuses levels as %s', (_label, levels) => {
    expect(isSyncPullResponse({ ...fullPage, levels })).toBe(false);
  });

  it.each([
    ['a null cursor', { nextCursor: null }],
    ['a string hasMore', { hasMore: 'false' }],
    ['rows that are not an array', { events: {} }],
  ])('refuses %s', (_label, overrides) => {
    expect(isSyncPullResponse({ ...fullPage, ...overrides })).toBe(false);
  });

  it('refuses what is not an object', () => {
    expect(isSyncPullResponse(null)).toBe(false);
    expect(isSyncPullResponse([])).toBe(false);
  });
});

describe('row guards', () => {
  it('checks the tombstones and the levels on their own', () => {
    expect(isSyncTombstone(tombstone('b1'))).toBe(true);
    expect(isSyncTombstone({ id: 'b1', updatedAt: T2, deletedAt: null })).toBe(false);
    expect(isSyncSiteTombstone(siteTombstone('s1', 's2'))).toBe(true);
    expect(isSyncSiteTombstone({ ...siteTombstone('s1'), mergedIntoId: 42 })).toBe(false);
    expect(isSyncLevel(syncLevel('n1'))).toBe(true);
    expect(isSyncLevel({ ...syncLevel('n1'), rank: '1' })).toBe(false);
  });
});
