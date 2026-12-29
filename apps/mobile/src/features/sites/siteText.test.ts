import { syncSite } from '@e-deep/client/testing';

import { localSitesOf } from './localSites';
import { foundSites, positionText, siteInfoFacts } from './siteText';

const NOTHING = {
  type: null,
  depthMinM: null,
  depthMaxM: null,
  locality: null,
  region: null,
} as const;
const factsOf = (fields: Parameters<typeof syncSite>[1]) =>
  localSitesOf([syncSite('s1', { ...NOTHING, ...fields })], [])
    .flatMap(siteInfoFacts)
    .map(({ value, spoken }) => [value, spoken]);

it('says a position with its hemispheres', () => {
  expect(positionText({ latitude: 42.5849, longitude: 8.7234 })).toEqual({
    text: '42,585° N · 8,723° E',
    spoken: '42,585 degrés nord, 8,723 degrés est',
  });
  expect(positionText({ latitude: -17.5, longitude: -149.8 })).toEqual({
    text: '17,500° S · 149,800° W',
    spoken: '17,500 degrés sud, 149,800 degrés ouest',
  });
});

it('gives the usual depths, even when only one is known', () => {
  expect(factsOf({ depthMinM: 15, depthMaxM: 60 })).toEqual([
    ['15 à 60 m', 'Profondeur, 15 à 60 mètres'],
  ]);
  expect(factsOf({ depthMinM: 15 })).toEqual([['dès 15 m', 'Profondeur, dès 15 mètres']]);
  expect(factsOf({ depthMaxM: 60 })).toEqual([['jusqu’à 60 m', 'Profondeur, jusqu’à 60 mètres']]);
});

it('leaves out what was not entered', () => {
  expect(factsOf({})).toEqual([]);
  expect(factsOf({ type: 'grotte', region: 'Corse' })).toEqual([
    ['Grotte', 'Type, Grotte'],
    ['Corse', 'Région, Corse'],
  ]);
});

it('counts the sites found', () => {
  expect([0, 1, 2].map(foundSites)).toEqual([
    'Aucun site trouvé',
    '1 site trouvé',
    '2 sites trouvés',
  ]);
});
