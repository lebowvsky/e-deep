import type { LostChange } from '@/shared/lib/localStore/logbook';

import { lostChangeText } from './lostChangeText';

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
