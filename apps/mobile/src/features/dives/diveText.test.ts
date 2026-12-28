import { spokenDuration, spokenMonth, spokenTotal } from './diveText';

it.each([
  [1, '1 minute'],
  [48, '48 minutes'],
  [60, '1 heure'],
  [121, '2 heures 1 minute'],
  [5063, '84 heures 23 minutes'],
])('spells out %i minutes', (minutes, spoken) => {
  expect(spokenDuration(minutes)).toBe(spoken);
});

it('names the totals of the log and of a month', () => {
  expect(spokenTotal({ count: 127, minutes: 5063 })).toBe('127 plongées, 84 heures 23 minutes');
  expect(spokenMonth('2026-04', { count: 1, minutes: 48 })).toBe(
    'Avril 2026, 1 plongée, 48 minutes',
  );
});
