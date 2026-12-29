import {
  announcedField,
  fieldsToFix,
  spokenDay,
  spokenField,
  spokenProposal,
  writtenDay,
} from './formText';

it('writes and says a day', () => {
  expect(writtenDay('2026-04-09')).toBe('09/04/2026');
  expect(spokenDay('2026-04-09')).toBe('jeudi 9 avril 2026');
});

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

it.each([
  ['maxDepthM', '41', { warning: 'Au-delà' }, 'Profondeur max, 41 mètres, attention, au-delà'],
  ['maxDepthM', '', { error: 'Indique-la.' }, 'Profondeur max, erreur, indique-la.'],
  ['durationMin', '44', {}, 'Durée, 44 minutes'],
] as const)('announces %s « %s »', (field, value, issues, text) => {
  expect(announcedField(field, value, issues)).toBe(text);
});

it('counts the fields to fix', () => {
  expect([1, 2].map(fieldsToFix)).toEqual(['1 champ à corriger', '2 champs à corriger']);
});

it.each([
  [210, 'proposé : 3 heures 30 après la plongée 127'],
  [60, 'proposé : 1 heure après la plongée 127'],
  [45, 'proposé : 45 minutes après la plongée 127'],
])('says a surface interval of %i minutes', (intervalMin, text) => {
  expect(spokenProposal({ intervalMin, previousNumber: 127 })).toBe(text);
});
