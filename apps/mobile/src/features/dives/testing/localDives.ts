// A log of three dives as the local base gives it: one with every field, two with the required ones.
import {
  syncBuddy,
  syncEvent,
  syncLevel,
  syncParticipation,
  syncSite,
} from '@e-deep/client/testing';

import type { LocalDive } from '@/shared/lib/localStore/logbook';

const revellata = syncSite('s1', {
  name: 'Pointe de la Revellata',
  locality: 'Calvi',
  region: 'Corse',
});
const n2 = { ...syncLevel('n2'), code: 'N2' };
const lucas = {
  ...syncBuddy('b1', { firstName: 'Lucas', lastName: 'Bernard' }),
  level: { ...syncLevel('n3'), code: 'N3' },
};
const ines = { ...syncBuddy('b2', { firstName: 'Inès', lastName: 'Moreau' }), level: null };

export const FULL_DIVE: LocalDive = {
  number: 3,
  event: syncEvent('e3', 's1', {
    startedAt: '2026-04-09T10:12:00+02:00',
    utcOffsetMinutes: 120,
    entryType: 'BOAT',
    timeOfDay: 'DAY',
    weather: 'SUNNY',
    airTemperatureC: 18,
    seaState: 'CALM',
    currentStrength: 'WEAK',
    diveCenter: 'Calvi Plongée',
  }),
  participation: syncParticipation('p3', 'e3', {
    maxDepthM: 32.4,
    durationMin: 48,
    waterTemperatureC: 17,
    surfaceWaterTemperatureC: 19,
    visibilityM: 18,
    gasMix: 'NITROX32',
    hasDecompression: false,
    stopsOk: true,
    isRepetitive: false,
    safetyStopDurationMin: 3,
    safetyStopDepthM: 5,
    tankVolumeL: 12,
    tankMaterial: 'STEEL',
    startPressureBar: 200,
    endPressureBar: 60,
    suitType: 'WET',
    suitThicknessMm: 7,
    weightKg: 6,
    notes: 'Belle descente le long du tombant.',
    observations: [
      { label: 'Mérou brun', count: 2 },
      { label: 'Murène', count: null },
    ],
  }),
  site: revellata,
  buddies: [lucas, ines],
  diverLevel: n2,
  missingBuddyIds: [],
  unsent: null,
  toFix: null,
  isServed: true,
};

const NOTHING_ENTERED = {
  waterTemperatureC: null,
  surfaceWaterTemperatureC: null,
  visibilityM: null,
  safetyStopDurationMin: null,
  safetyStopDepthM: null,
  isRepetitive: null,
  tankVolumeL: null,
  tankMaterial: null,
  startPressureBar: null,
  endPressureBar: null,
  suitType: null,
  suitThicknessMm: null,
  weightKg: null,
  notes: null,
  observations: [],
} as const;

export const BARE_DIVE: LocalDive = {
  number: 2,
  event: syncEvent('e2', 's2', {
    startedAt: '2026-04-08T14:00:00+02:00',
    utcOffsetMinutes: 120,
    entryType: null,
    timeOfDay: null,
    weather: null,
    airTemperatureC: null,
    seaState: null,
    currentStrength: null,
    diveCenter: null,
  }),
  participation: syncParticipation('p2', 'e2', {
    ...NOTHING_ENTERED,
    observations: [],
    maxDepthM: 18.6,
    durationMin: 52,
    gasMix: 'AIR',
    stopsOk: false,
  }),
  site: syncSite('s2', { name: 'La Bibliothèque', locality: null, region: null }),
  buddies: [],
  diverLevel: null,
  missingBuddyIds: [],
  unsent: null,
  toFix: null,
  isServed: true,
};

export const LOCAL_DIVES: LocalDive[] = [
  FULL_DIVE,
  BARE_DIVE,
  {
    ...BARE_DIVE,
    number: 1,
    event: { ...BARE_DIVE.event, id: 'e1', siteId: 's1', startedAt: '2026-03-22T10:05:00+01:00' },
    participation: { ...BARE_DIVE.participation, id: 'p1', eventId: 'e1', maxDepthM: 30.8 },
    site: revellata,
    buddies: [lucas],
  },
];
