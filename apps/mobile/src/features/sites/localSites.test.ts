import { syncSite } from '@e-deep/client/testing';

import { LOCAL_DIVES } from '@/features/dives/testing/localDives';
import { toLoggedDive } from '@/features/dives/toLoggedDive';

import { findSites, groupByRegion, localSitesOf } from './localSites';

const SELF = { id: 'd1', firstName: 'Léa', lastName: '', initials: 'L', isSelf: true };
const LOG = LOCAL_DIVES.map((dive) => toLoggedDive(dive, SELF));
const place = (locality: string | null, region: string | null) => ({ locality, region });
const SITES = localSitesOf(
  [
    syncSite('s4', { name: 'Les Glénan', ...place('Fouesnant', 'Bretagne') }),
    syncSite('s2', { name: 'La Bibliothèque', ...place(null, null) }),
    syncSite('s3', { name: 'Grotte de la Revellata', ...place('Calvi', 'Corse') }),
    syncSite('s1', { name: 'Pointe de la Revellata', ...place('Calvi', 'Corse') }),
  ],
  LOG,
);
const names = (sites: readonly { name: string }[]) => sites.map(({ name }) => name);

it('gives each site its dives, the latest first', () => {
  const revellata = SITES.find(({ id }) => id === 's1');
  expect(revellata?.dives.map(({ number }) => number)).toEqual([3, 1]);
  expect(SITES.find(({ id }) => id === 's4')?.diveCount).toBe(0);
});

it('groups them by region, the most dived first, and those without a region last', () => {
  expect(
    groupByRegion(SITES).map(({ region, diveCount, data }) => [region, diveCount, names(data)]),
  ).toEqual([
    ['Bretagne', 0, ['Les Glénan']],
    ['Corse', 2, ['Pointe de la Revellata', 'Grotte de la Revellata']],
    [null, 1, ['La Bibliothèque']],
  ]);
});

it('finds a site by its name, even with a typo, then by its place', () => {
  expect(names(findSites(SITES, 'revelata'))).toEqual([
    'Pointe de la Revellata',
    'Grotte de la Revellata',
  ]);
  expect(names(findSites(SITES, 'bretagne'))).toEqual(['Les Glénan']);
  expect(names(findSites(SITES, 'calvi'))).toEqual([
    'Pointe de la Revellata',
    'Grotte de la Revellata',
  ]);
  expect(findSites(SITES, 'marseille')).toEqual([]);
});
