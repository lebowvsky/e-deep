import { fromPickerDate, toPickerDate } from './pickedMoment';

const EMPTY = { date: '', entryTime: '', exitTime: '' };

it.each([
  ['date', '2026-03-29'],
  ['date', '2024-02-29'],
  // An hour that does not exist on the day of the spring time change.
  ['entryTime', '02:30'],
  ['exitTime', '00:00'],
] as const)('gives %s %s back unchanged', (field, value) => {
  expect(fromPickerDate(field, toPickerDate(field, { ...EMPTY, [field]: value }))).toBe(value);
});

it('opens an empty exit on the immersion, an empty immersion at 10:00', () => {
  const values = { ...EMPTY, entryTime: '14:30' };
  expect(fromPickerDate('exitTime', toPickerDate('exitTime', values))).toBe('14:30');
  expect(fromPickerDate('entryTime', toPickerDate('entryTime', EMPTY))).toBe('10:00');
});
