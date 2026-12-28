import { spokenTime, visibilityLabel } from './detailText';

it.each([
  ['10:12', '10 heures 12'],
  ['11:00', '11 heures'],
  ['01:05', '1 heure 5'],
  ['00:30', '0 heure 30'],
])('reads %s as « %s »', (time, spoken) => {
  expect(spokenTime(time)).toBe(spoken);
});

it.each([
  [4, 'Faible'],
  [5, 'Moyenne'],
  [14, 'Moyenne'],
  [15, 'Bonne'],
  [24, 'Bonne'],
  [25, 'Excellente'],
])('qualifies a visibility of %i m as « %s »', (visibilityM, label) => {
  expect(visibilityLabel(visibilityM)).toBe(label);
});
