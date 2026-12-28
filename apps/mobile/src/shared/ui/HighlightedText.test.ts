import { splitMatches } from './HighlightedText';

const marked = (text: string, query: string) =>
  splitMatches(text, query)
    .map(({ part, isMatch }) => (isMatch ? `[${part}]` : part))
    .join('');

it.each([
  ['Pointe de la Revellata', 'revel', 'Pointe de la [Revel]lata'],
  ['Épave du Donator', 'donator epave', '[Épave] du [Donator]'],
  ['Épave du Donator', 'pave epa', '[Épa][ve] du Donator'],
  ['Calvi', 'corse', 'Calvi'],
  ['Calvi', '  ', 'Calvi'],
])('marks in « %s » the words of « %s »', (text, query, expected) => {
  expect(marked(text, query)).toBe(expected);
});
