import { evaluateCase, INTL_CASES, reveal, type IntlCase } from './intlCases';

const checked = INTL_CASES.filter(
  (intlCase): intlCase is IntlCase & { expected: string } => intlCase.expected !== null,
);

describe('INTL_CASES under Node (V8 + ICU, the engine family of the browsers)', () => {
  it('has unique ids', () => {
    const ids = INTL_CASES.map((intlCase) => intlCase.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(checked.map((intlCase) => [intlCase.id, intlCase] as const))(
    '%s: the expected value is what Node gives',
    (_id, intlCase) => {
      expect(evaluateCase(intlCase)).toMatchObject({ actual: intlCase.expected, status: 'match' });
    },
  );

  it('shows the device-dependent cases as information only', () => {
    const infos = INTL_CASES.filter((intlCase) => intlCase.expected === null);
    expect(infos.length).toBeGreaterThan(0);
    for (const intlCase of infos) {
      expect(evaluateCase(intlCase).status).toBe('info');
    }
  });
});

describe('evaluateCase', () => {
  it('reports a different value as a mismatch', () => {
    const result = evaluateCase({ id: 'x', label: 'x', run: () => 'a', expected: 'b' });
    expect(result).toEqual({ id: 'x', label: 'x', actual: 'a', expected: 'b', status: 'mismatch' });
  });

  it('turns a thrown error into a result, never a crash', () => {
    const result = evaluateCase({
      id: 'x',
      label: 'x',
      run: () => {
        throw new TypeError('URL.pathname is not implemented');
      },
      expected: 'b',
    });
    expect(result).toMatchObject({
      actual: 'Erreur : TypeError: URL.pathname is not implemented',
      status: 'mismatch',
    });
  });
});

describe('reveal', () => {
  it('writes non-ASCII spaces and combining marks as code points', () => {
    expect(reveal('1 234,5 é')).toBe('1<U+202F>234,5 e<U+0301>');
  });

  it('keeps plain text and plain spaces', () => {
    expect(reveal('mer. 08 avr.')).toBe('mer. 08 avr.');
  });
});
