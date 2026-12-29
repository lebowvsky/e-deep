import { DIVER_ID } from '@/features/auth/testing/sessionFixtures';
import {
  syncEvent,
  syncLevel,
  syncParticipation,
  syncSite,
  syncBuddy,
} from '@e-deep/client/testing';

import type { LocalDive } from '@/shared/lib/localStore/logbook';

import { differingFields, writtenText } from './conflictText';
import { toLoggedDive, toSelfMember } from './toLoggedDive';

const self = toSelfMember({ id: DIVER_ID, firstName: 'Léa', level: null });
const BASE: LocalDive = {
  number: 1,
  event: syncEvent('e1', 's1'),
  participation: syncParticipation('p1', 'e1'),
  site: syncSite('s1'),
  buddies: [],
  missingBuddyIds: [],
  diverLevel: null,
  unsent: null,
  toFix: null,
  isServed: true,
};
const event = (change: Partial<LocalDive['event']>): LocalDive => ({
  ...BASE,
  event: { ...BASE.event, ...change },
});
const participation = (change: Partial<LocalDive['participation']>): LocalDive => ({
  ...BASE,
  participation: { ...BASE.participation, ...change },
});

describe('differingFields', () => {
  // Every field the form can change: one left out would show two versions that look the same.
  it.each<[string, LocalDive]>([
    ['Site', { ...BASE, site: syncSite('s2') }],
    ['Date', event({ startedAt: '2026-04-09T10:06:00+02:00' })],
    ['Type', event({ entryType: 'BOAT' })],
    ['Type', event({ timeOfDay: 'NIGHT' })],
    ['Météo', event({ weather: 'SUNNY' })],
    ['Météo', event({ airTemperatureC: 19 })],
    ['Mer', event({ seaState: 'CALM' })],
    ['Courant', event({ currentStrength: 'STRONG' })],
    ['Structure', event({ diveCenter: 'Club' })],
    ['Profondeur max', participation({ maxDepthM: 28.6 })],
    ['Durée', participation({ durationMin: 61 })],
    ['Eau', participation({ waterTemperatureC: 14 })],
    ['Eau', participation({ surfaceWaterTemperatureC: 16 })],
    ['Visibilité', participation({ visibilityM: 12 })],
    ['Palier de sécurité', participation({ safetyStopDurationMin: 3, safetyStopDepthM: 5 })],
    ['Paliers de décompression', participation({ hasDecompression: true })],
    ['Plongée successive', participation({ isRepetitive: true })],
    ['Paliers', participation({ stopsOk: false })],
    ['Gaz', participation({ gasMix: 'NITROX32' })],
    ['Bloc', participation({ tankVolumeL: 12 })],
    ['Bloc', participation({ tankMaterial: 'STEEL' })],
    ['Pression', participation({ startPressureBar: 200 })],
    ['Pression', participation({ endPressureBar: 60 })],
    ['Combinaison', participation({ suitType: 'WET' })],
    ['Combinaison', participation({ suitThicknessMm: 7 })],
    ['Lest', participation({ weightKg: 4 })],
    ['Notes', participation({ notes: 'Un congre.' })],
    ['Observations', participation({ observations: [{ label: 'Mérou', count: 2 }] })],
    ['Palanquée', { ...BASE, buddies: [{ ...syncBuddy('b1'), level: syncLevel('l1') }] }],
  ])('shows « %s » when only it differs', (label, mine) => {
    const { server, mine: own } = differingFields(
      toLoggedDive(BASE, self),
      toLoggedDive(mine, self),
      [],
    );
    expect(server.map((field) => field.label)).toEqual([label]);
    expect(own.map((field) => field.label)).toEqual([label]);
    expect(own[0]?.spoken).not.toBe(server[0]?.spoken);
  });

  it('says that a member the device has not received yet is on one side only', () => {
    const server = toLoggedDive({ ...BASE, missingBuddyIds: ['b9'] }, self);
    const fields = differingFields(server, toLoggedDive(BASE, self), []);
    expect(fields.server).toMatchObject([{ label: 'Palanquée', value: '1 membre à synchroniser' }]);
    expect(fields.mine).toMatchObject([{ label: 'Palanquée', value: '—' }]);
  });

  it('tells apart two sites of the same name', () => {
    const site = { ...syncSite('s2'), name: syncSite('s1').name };
    const mine = toLoggedDive({ ...BASE, site, event: { ...BASE.event, siteId: 's2' } }, self);
    expect(differingFields(toLoggedDive(BASE, self), mine, []).mine).toMatchObject([
      { label: 'Site' },
    ]);
  });

  it('shows the level this version gives to a known buddy', () => {
    const dive = toLoggedDive(BASE, self);
    const given = [{ firstName: 'Lucas', lastName: 'Bernard', levelCode: 'N3' }];
    expect(differingFields(dive, dive, given)).toMatchObject({
      server: [],
      mine: [{ label: 'Niveau donné à Lucas Bernard', value: 'N3' }],
    });
  });

  it('shows nothing of two versions alike', () => {
    const dive = toLoggedDive(BASE, self);
    expect(differingFields(dive, dive, [])).toEqual({ server: [], mine: [] });
  });
});

it('dates a version on the clock of the device', () => {
  const now = new Date(2026, 3, 9, 12, 0);
  expect(writtenText('Modifiée', new Date(2026, 3, 9, 9, 5), now)).toEqual({
    text: 'Modifiée aujourd’hui à 9:05',
    spoken: 'modifiée aujourd’hui à 9 heures 5',
  });
  expect(writtenText('Supprimée', new Date(2026, 3, 6, 18, 30), now).text).toBe(
    'Supprimée il y a 3 jours à 18:30',
  );
});
