import { describe, expect, it } from 'vitest';
import { elise, lucas, makeDive, thao, MOCK_SITES, SELF } from '@e-deep/client/testing';
import { formSourcesOf } from '../mocks/diveFormFixture';
import { proposeSurfaceInterval, diveNumberFor, proposeSurfaceIntervalFor } from './sources';

const bibliotheque = {
  id: 's02',
  name: 'La Bibliothèque',
  place: 'Calvi · Corse',
  region: 'corse',
  regionName: 'Corse',
};

const log = [
  makeDive({ number: 1, date: '2026-04-08T09:00:00+02:00', team: [SELF, lucas, thao] }),
  makeDive({ number: 2, date: '2026-04-08T14:00:00+02:00', team: [SELF, lucas], durationMin: 50 }),
  makeDive({
    number: 3,
    date: '2026-04-09T10:00:00+02:00',
    team: [SELF, elise],
    site: bibliotheque,
  }),
];

describe('buildDiveFormSources', () => {
  const sources = formSourcesOf(log);

  it('lists my sites with their dive counts, most dived first', () => {
    expect(sources.sites).toEqual([
      { id: 's01', name: 'Pointe de la Revellata', place: 'Calvi · Corse', diveCount: 2 },
      { id: 's02', name: 'La Bibliothèque', place: 'Calvi · Corse', diveCount: 1 },
    ]);
  });

  it('gives the regions of my sites and the one of the latest dive', () => {
    expect(sources.regions).toStrictEqual(['Calvi · Corse']);
    // #3, at the Bibliothèque.
    expect(sources.lastRegion).toBe('Calvi · Corse');
    expect(formSourcesOf([]).lastRegion).toBeNull();
  });

  it('lists my sites as the API serves them, the new ones without dive', () => {
    const { sites } = formSourcesOf(log, [
      { ...MOCK_SITES.revellata, name: 'La Revellata' },
      MOCK_SITES.grotteAuxCorbs,
    ]);

    expect(sites).toEqual([
      { id: 's01', name: 'La Revellata', place: 'Calvi · Corse', diveCount: 2 },
      { id: 's24', name: 'Revellata — Grotte aux Corbs', place: 'Calvi · Corse', diveCount: 0 },
    ]);
  });

  it('lists the divers met by frequency, the diver left out', () => {
    expect(sources.divers.map(({ member, count }) => [member.firstName, count])).toEqual([
      ['Lucas', 2],
      ['Élise', 1],
      ['Thao', 1],
    ]);
    expect(sources.frequentDivers).toHaveLength(3);
  });

  it('gives the highest number, and no dive centre nor species (absent from the log)', () => {
    expect(sources.maxNumber).toBe(3);
    expect(formSourcesOf([]).maxNumber).toBe(0);
    expect(sources.diveCenters).toEqual([]);
    expect(sources.species).toEqual([]);
  });
});

describe('diveNumberFor', () => {
  /** A dive written at +02:00: an edit (`diveId` left out of the count), or a new dive's id. */
  const at = (diveId: string) =>
    ({
      kind: 'update',
      diveId,
      utcOffsetMinutes: 120,
      observationCounts: new Map(),
      isRepetitive: null,
      baseUpdatedAt: '2026-04-09T07:30:00.000Z',
    }) as const;

  it('gives the rank the dive will have in the log, by its start (D26)', () => {
    expect(diveNumberFor(log, { date: '2026-04-10', entryTime: '09:00' }, at('n'), 'n')).toBe(4);
    expect(diveNumberFor(log, { date: '2026-04-08', entryTime: '12:00' }, at('n'), 'n')).toBe(2);
    expect(diveNumberFor(log, { date: '2026-04-01', entryTime: '09:00' }, at('n'), 'n')).toBe(1);
  });

  it('places a dive without immersion at the end of its day, and last without a date', () => {
    expect(diveNumberFor(log, { date: '2026-04-08', entryTime: '' }, at('n'), 'n')).toBe(3);
    expect(diveNumberFor(log, { date: '', entryTime: '' }, { kind: 'create' }, 'n')).toBe(4);
  });

  it('breaks a tie on the start by id, like the API', () => {
    const start = { date: '2026-04-08', entryTime: '14:00' };
    expect(diveNumberFor(log, start, at('a'), 'a')).toBe(2);
    expect(diveNumberFor(log, start, at('z'), 'z')).toBe(3);
  });

  it('moves the edited dive with its new date, itself left out of the count', () => {
    expect(diveNumberFor(log, { date: '2026-04-08', entryTime: '14:00' }, at('d2'), 'n')).toBe(2);
    expect(diveNumberFor(log, { date: '2026-04-10', entryTime: '09:00' }, at('d2'), 'n')).toBe(3);
  });
});

describe('proposeSurfaceInterval', () => {
  it('measures from the end of the previous dive, under 12 h', () => {
    // #2 ends at 14:50.
    expect(proposeSurfaceInterval(log, '2026-04-08T16:20:00+02:00', null)).toEqual({
      intervalMin: 90,
      previousNumber: 2,
    });
    expect(proposeSurfaceInterval(log, '2026-04-09T02:50:00+02:00', null)).toBeNull();
    expect(proposeSurfaceInterval(log, '2026-04-08T08:00:00+02:00', null)).toBeNull();
  });

  it('proposes nothing while a dive of the log is under way at the immersion', () => {
    // #2 runs from 14:00 to 14:50.
    expect(proposeSurfaceInterval(log, '2026-04-08T14:30:00+02:00', null)).toBeNull();
    // Ending exactly at the immersion is no overlap: the interval is 0, not proposed.
    expect(proposeSurfaceInterval(log, '2026-04-08T14:50:00+02:00', null)).toBeNull();
    expect(proposeSurfaceInterval(log, '2026-04-08T14:51:00+02:00', null)).toEqual({
      intervalMin: 1,
      previousNumber: 2,
    });
  });

  it('skips the edited dive itself', () => {
    expect(proposeSurfaceInterval(log, '2026-04-08T14:00:00+02:00', 'd2')).toEqual({
      intervalMin: 255,
      previousNumber: 1,
    });
  });

  it('reads the start of the edited dive in its own offset, and waits for valid values', () => {
    const update = {
      kind: 'update',
      diveId: 'd2',
      utcOffsetMinutes: 120,
      observationCounts: new Map(),
      isRepetitive: null,
      baseUpdatedAt: '2026-04-09T07:30:00.000Z',
    } as const;
    const entry = { date: '2026-04-08', entryTime: '14:00' };
    expect(proposeSurfaceIntervalFor(log, entry, update)).toEqual({
      intervalMin: 255,
      previousNumber: 1,
    });
    expect(proposeSurfaceIntervalFor(log, { ...entry, entryTime: '' }, update)).toBeNull();
    expect(proposeSurfaceIntervalFor(log, { ...entry, date: '' }, { kind: 'create' })).toBeNull();
  });
});
