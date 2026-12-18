import type {
  SyncBuddyRecord,
  SyncEventRecord,
  SyncLevel,
  SyncParticipationRecord,
  SyncSiteRecord,
} from '@e-deep/shared';
import { toSyncInstant, type SyncInstant } from '../../common/sync/sync-instant';
import type { PulledItem } from '../../common/sync/sync.types';
import { Buddy } from '../buddies/buddy.entity';
import { CertificationLevel } from '../certification-levels/certification-level.entity';
import { DiveSite } from '../dive-sites/dive-site.entity';
import { DiveEvent } from '../dives/dive-event.entity';
import { DiveParticipation } from '../dives/dive-participation.entity';
import type { ParticipationWithBuddies } from '../dives/dive.types';
import {
  toSyncBuddy,
  toSyncEvent,
  toSyncLevel,
  toSyncParticipation,
  toSyncSite,
} from './sync-pull.mapper';

const UPDATED_AT = toSyncInstant('2026-12-18T09:00:00.123456Z');
const DELETED_AT = toSyncInstant('2026-12-18T09:00:00.123455Z');
/** The entity's own `Date`s: milliseconds only, never what the pull serves. */
const ENTITY_DATE = new Date('2001-01-01T00:00:00.000Z');

const LEVEL_ID = '01900000-0000-7000-8000-0000000000b2';
const SITE_ID = '01900000-0000-7000-8000-0000000000a1';
const TARGET_SITE_ID = '01900000-0000-7000-8000-0000000000a2';
const BUDDY_ID = '01900000-0000-7000-8000-0000000000b1';
const OTHER_BUDDY_ID = '01900000-0000-7000-8000-0000000000b3';
const EVENT_ID = '01900000-0000-7000-8000-0000000000e1';
const PARTICIPATION_ID = '01900000-0000-7000-8000-0000000000f1';
const OWNER_ID = '01900000-0000-7000-8000-000000000001';

/**
 * Every key of a record type, checked by the compiler both ways (`satisfies`): a field added to
 * the shared type without being listed here, or listed without existing, fails the typecheck.
 */
const SITE_KEYS = {
  id: true,
  name: true,
  locality: true,
  region: true,
  area: true,
  latitude: true,
  longitude: true,
  type: true,
  depthMinM: true,
  depthMaxM: true,
  accessNotes: true,
  createdVia: true,
  updatedAt: true,
  deletedAt: true,
} as const satisfies Record<keyof SyncSiteRecord, true>;

const BUDDY_KEYS = {
  id: true,
  firstName: true,
  lastName: true,
  certificationLevelId: true,
  updatedAt: true,
  deletedAt: true,
} as const satisfies Record<keyof SyncBuddyRecord, true>;

const EVENT_KEYS = {
  id: true,
  siteId: true,
  startedAt: true,
  utcOffsetMinutes: true,
  entryType: true,
  timeOfDay: true,
  weather: true,
  airTemperatureC: true,
  seaState: true,
  currentStrength: true,
  diveCenter: true,
  updatedAt: true,
  deletedAt: true,
} as const satisfies Record<keyof SyncEventRecord, true>;

const PARTICIPATION_KEYS = {
  id: true,
  eventId: true,
  certificationLevelId: true,
  maxDepthM: true,
  durationMin: true,
  waterTemperatureC: true,
  visibilityM: true,
  gasMix: true,
  hasDecompression: true,
  stopsOk: true,
  notes: true,
  surfaceWaterTemperatureC: true,
  safetyStopDurationMin: true,
  safetyStopDepthM: true,
  isRepetitive: true,
  o2Percent: true,
  tankVolumeL: true,
  tankMaterial: true,
  startPressureBar: true,
  endPressureBar: true,
  suitType: true,
  suitThicknessMm: true,
  weightKg: true,
  buddyIds: true,
  observations: true,
  updatedAt: true,
  deletedAt: true,
} as const satisfies Record<keyof SyncParticipationRecord, true>;

const LEVEL_KEYS = {
  id: true,
  agency: true,
  code: true,
  label: true,
  rank: true,
  isActive: true,
} as const satisfies Record<keyof SyncLevel, true>;

const keysOf = (keys: object): string[] => Object.keys(keys).sort();

function pulled<T>(value: T, deletedAt: SyncInstant | null = null): PulledItem<T> {
  return { value, updatedAt: UPDATED_AT, deletedAt };
}

function site(values: Partial<DiveSite> = {}): DiveSite {
  return Object.assign(new DiveSite(), {
    id: SITE_ID,
    ownerId: OWNER_ID,
    name: 'La Vesse',
    locality: 'Le Rove',
    region: 'Côte Bleue',
    area: 'Méditerranée',
    latitude: 43.33,
    longitude: 5.25,
    type: 'reef',
    depthMinM: 5,
    depthMaxM: 40,
    accessNotes: 'From the harbour',
    createdVia: 'full',
    mergedIntoId: null,
    createdAt: ENTITY_DATE,
    updatedAt: ENTITY_DATE,
    deletedAt: null,
    ...values,
  });
}

function buddy(values: Partial<Buddy> = {}): Buddy {
  return Object.assign(new Buddy(), {
    id: BUDDY_ID,
    ownerId: OWNER_ID,
    firstName: 'Sam',
    lastName: 'Durand',
    linkedDiverId: '01900000-0000-7000-8000-000000000002',
    certificationLevelId: LEVEL_ID,
    createdAt: ENTITY_DATE,
    updatedAt: ENTITY_DATE,
    deletedAt: null,
    ...values,
  });
}

function event(values: Partial<DiveEvent> = {}): DiveEvent {
  return Object.assign(new DiveEvent(), {
    id: EVENT_ID,
    creatorId: OWNER_ID,
    siteId: SITE_ID,
    startedAt: new Date('2026-07-14T08:05:00.000Z'),
    utcOffsetMinutes: 120,
    entryType: 'boat',
    timeOfDay: 'morning',
    weather: 'sunny',
    airTemperatureC: 27.5,
    seaState: 'calm',
    currentStrength: 'none',
    diveCenter: 'Calvi Plongée',
    createdAt: ENTITY_DATE,
    updatedAt: ENTITY_DATE,
    deletedAt: null,
    ...values,
  });
}

function participation(
  values: Partial<DiveParticipation> = {},
  team: Partial<Omit<ParticipationWithBuddies, 'participation'>> = {},
): ParticipationWithBuddies {
  return {
    participation: Object.assign(new DiveParticipation(), {
      id: PARTICIPATION_ID,
      diveEventId: EVENT_ID,
      diverId: OWNER_ID,
      certificationLevelId: LEVEL_ID,
      maxDepthM: 32.5,
      durationMin: 52,
      waterTemperatureC: 19,
      visibilityM: 20,
      gasMix: 'NITROX32',
      hasDecompression: false,
      stopsOk: true,
      notes: 'Mérous et barracudas',
      surfaceWaterTemperatureC: 22,
      safetyStopDurationMin: 3,
      safetyStopDepthM: 5,
      isRepetitive: true,
      o2Percent: null,
      tankVolumeL: 12,
      tankMaterial: 'steel',
      startPressureBar: 200,
      endPressureBar: 50,
      suitType: 'wet',
      suitThicknessMm: 5,
      weightKg: 6,
      createdAt: ENTITY_DATE,
      updatedAt: ENTITY_DATE,
      deletedAt: null,
      ...values,
    }),
    buddyIds: team.buddyIds ?? [OTHER_BUDDY_ID, BUDDY_ID],
    observations: team.observations ?? [
      { label: 'Mérou', count: 2 },
      { label: 'Barracuda', count: null },
      { label: 'Anémone', count: 12 },
    ],
  };
}

describe('sync pull mapper', () => {
  describe('live rows: every field of the shared type, the SQL instants', () => {
    it('site', () => {
      const record = toSyncSite(pulled(site()));

      expect(keysOf(record)).toEqual(keysOf(SITE_KEYS));
      expect(record).toStrictEqual({
        id: SITE_ID,
        name: 'La Vesse',
        locality: 'Le Rove',
        region: 'Côte Bleue',
        area: 'Méditerranée',
        latitude: 43.33,
        longitude: 5.25,
        type: 'reef',
        depthMinM: 5,
        depthMaxM: 40,
        accessNotes: 'From the harbour',
        createdVia: 'full',
        updatedAt: UPDATED_AT,
        deletedAt: null,
      });
    });

    it('buddy: neither the linked account nor the owner', () => {
      const record = toSyncBuddy(pulled(buddy()));

      expect(keysOf(record)).toEqual(keysOf(BUDDY_KEYS));
      expect(record).toStrictEqual({
        id: BUDDY_ID,
        firstName: 'Sam',
        lastName: 'Durand',
        certificationLevelId: LEVEL_ID,
        updatedAt: UPDATED_AT,
        deletedAt: null,
      });
    });

    it('event: startedAt as local wall clock with its own offset', () => {
      const record = toSyncEvent(pulled(event()));

      expect(keysOf(record)).toEqual(keysOf(EVENT_KEYS));
      expect(record).toStrictEqual({
        id: EVENT_ID,
        siteId: SITE_ID,
        startedAt: '2026-07-14T10:05:00+02:00',
        utcOffsetMinutes: 120,
        entryType: 'boat',
        timeOfDay: 'morning',
        weather: 'sunny',
        airTemperatureC: 27.5,
        seaState: 'calm',
        currentStrength: 'none',
        diveCenter: 'Calvi Plongée',
        updatedAt: UPDATED_AT,
        deletedAt: null,
      });
    });

    it.each<[number, string]>([
      [0, '2026-07-14T08:05:00+00:00'],
      [-210, '2026-07-14T04:35:00-03:30'],
      [345, '2026-07-14T13:50:00+05:45'],
      // Across midnight.
      [-600, '2026-07-13T22:05:00-10:00'],
    ])('event: startedAt with an offset of %i minutes', (utcOffsetMinutes, startedAt) => {
      const record = toSyncEvent(pulled(event({ utcOffsetMinutes })));

      expect(record).toMatchObject({ startedAt, utcOffsetMinutes });
    });

    it('participation: team, observations in the order entered, the level of the dive', () => {
      const record = toSyncParticipation(pulled(participation()));

      expect(keysOf(record)).toEqual(keysOf(PARTICIPATION_KEYS));
      expect(record).toStrictEqual({
        id: PARTICIPATION_ID,
        eventId: EVENT_ID,
        certificationLevelId: LEVEL_ID,
        maxDepthM: 32.5,
        durationMin: 52,
        waterTemperatureC: 19,
        visibilityM: 20,
        gasMix: 'NITROX32',
        hasDecompression: false,
        stopsOk: true,
        notes: 'Mérous et barracudas',
        surfaceWaterTemperatureC: 22,
        safetyStopDurationMin: 3,
        safetyStopDepthM: 5,
        isRepetitive: true,
        o2Percent: null,
        tankVolumeL: 12,
        tankMaterial: 'steel',
        startPressureBar: 200,
        endPressureBar: 50,
        suitType: 'wet',
        suitThicknessMm: 5,
        weightKg: 6,
        buddyIds: [OTHER_BUDDY_ID, BUDDY_ID],
        observations: [
          { label: 'Mérou', count: 2 },
          { label: 'Barracuda', count: null },
          { label: 'Anémone', count: 12 },
        ],
        updatedAt: UPDATED_AT,
        deletedAt: null,
      });
    });

    it('participation: an empty team and no observation are empty lists', () => {
      const record = toSyncParticipation(
        pulled(participation({}, { buddyIds: [], observations: [] })),
      );

      expect(record).toMatchObject({ buddyIds: [], observations: [] });
    });

    it('participation: copies the lists (never the loaded arrays themselves)', () => {
      const value = participation();

      const record = toSyncParticipation(pulled(value)) as SyncParticipationRecord;

      expect(record.buddyIds).not.toBe(value.buddyIds);
      expect(record.observations).not.toBe(value.observations);
    });
  });

  describe('tombstones: exactly their id and instants, never a copy of the data', () => {
    it('site: + mergedIntoId', () => {
      const record = toSyncSite(pulled(site({ mergedIntoId: TARGET_SITE_ID }), DELETED_AT));

      expect(keysOf(record)).toEqual(['deletedAt', 'id', 'mergedIntoId', 'updatedAt']);
      expect(record).toStrictEqual({
        id: SITE_ID,
        updatedAt: UPDATED_AT,
        deletedAt: DELETED_AT,
        mergedIntoId: TARGET_SITE_ID,
      });
    });

    it('site deleted without a merge: mergedIntoId null', () => {
      expect(toSyncSite(pulled(site(), DELETED_AT))).toStrictEqual({
        id: SITE_ID,
        updatedAt: UPDATED_AT,
        deletedAt: DELETED_AT,
        mergedIntoId: null,
      });
    });

    it.each<[string, () => object]>([
      ['buddy', () => toSyncBuddy(pulled(buddy(), DELETED_AT))],
      ['event', () => toSyncEvent(pulled(event(), DELETED_AT))],
      ['participation', () => toSyncParticipation(pulled(participation(), DELETED_AT))],
    ])('%s', (_case, map) => {
      const record = map();

      expect(keysOf(record)).toEqual(['deletedAt', 'id', 'updatedAt']);
      expect(record).toMatchObject({ updatedAt: UPDATED_AT, deletedAt: DELETED_AT });
      // No health data, no name, no team, no observation.
      for (const marker of ['Mérou', 'Calvi', 'Durand', 'NITROX32', OTHER_BUDDY_ID, SITE_ID]) {
        expect(JSON.stringify(record)).not.toContain(marker);
      }
    });

    it('participation tombstone carries the participation id, not the event id', () => {
      expect(toSyncParticipation(pulled(participation(), DELETED_AT))).toStrictEqual({
        id: PARTICIPATION_ID,
        updatedAt: UPDATED_AT,
        deletedAt: DELETED_AT,
      });
    });
  });

  describe('levels', () => {
    it.each([true, false])('rank and isActive (%s) on top of the option', (isActive) => {
      const level = Object.assign(new CertificationLevel(), {
        id: LEVEL_ID,
        agency: 'FFESSM',
        code: 'N2',
        label: 'Niveau 2',
        rank: 2,
        isActive,
        createdAt: ENTITY_DATE,
        updatedAt: ENTITY_DATE,
      });

      const record = toSyncLevel(level);

      expect(keysOf(record)).toEqual(keysOf(LEVEL_KEYS));
      expect(record).toStrictEqual({
        id: LEVEL_ID,
        agency: 'FFESSM',
        code: 'N2',
        label: 'Niveau 2',
        rank: 2,
        isActive,
      });
    });
  });
});
