import type { LostChange, MergedSite } from '@/shared/lib/localStore/logbook';

import { lostChangeText, mergedSiteText } from './noticeText';

const CHANGE: LostChange = {
  id: 'e1',
  reason: 'deleted-elsewhere',
  isDeletion: false,
  startedAt: '2025-10-12T23:30:00-10:00',
  siteName: 'Épave du Rubis',
  writtenAt: null,
};

it.each<[Partial<LostChange>, string]>([
  [
    {},
    'Épave du Rubis, 12 octobre 2025. Cette plongée a été supprimée ailleurs : ta modification n’a pas été appliquée.',
  ],
  [
    { isDeletion: true, siteName: null },
    '12 octobre 2025. Cette plongée a été supprimée ailleurs : tu l’avais aussi supprimée ici.',
  ],
  [
    { startedAt: null, siteName: null },
    'Cette plongée a été supprimée ailleurs : ta modification n’a pas été appliquée.',
  ],
  [
    { reason: 'purged' },
    'Ton appareil est resté longtemps hors ligne. La plongée du 12 octobre 2025, Épave du Rubis, n’existe plus sur le serveur : ta modification n’a pas pu être envoyée.',
  ],
])('names the dive by what is known of it (%j)', (change, message) => {
  expect(lostChangeText({ ...CHANGE, ...change }).message).toBe(message);
});

it('speaks of the dives of a merged site only when there are some', () => {
  const site: MergedSite = {
    id: 's1',
    name: 'Revellata',
    into: { id: 's2', name: 'Pointe de la Revellata' },
    hasDives: true,
  };
  const merge = 'Le site Revellata a été fusionné avec Pointe de la Revellata sur le web.';
  expect(mergedSiteText(site).message).toBe(`${merge} Tes plongées y sont déjà rattachées.`);
  expect(mergedSiteText({ ...site, hasDives: false }).message).toBe(merge);
});
