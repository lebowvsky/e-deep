import { spokenField } from './fieldText';

it('says a field in one go: name, unit, obligation, value, then help', () => {
  expect(spokenField({ label: 'Site', required: true, value: 'aucun choix' })).toBe(
    'Site, obligatoire, aucun choix',
  );
  expect(spokenField({ label: 'Durée', unit: 'en minutes', hint: 'Modifiable' })).toBe(
    'Durée, en minutes, Modifiable',
  );
  expect(spokenField({ label: 'Site', hint: 'Calvi · Corse' })).toBe('Site, Calvi, Corse');
});

it('says an issue in place of the help', () => {
  expect(
    spokenField({ label: 'Sortie', value: '14 heures 12', hint: 'Aide', error: 'La sortie…' }),
  ).toBe('Sortie, 14 heures 12, erreur, la sortie…');
});
