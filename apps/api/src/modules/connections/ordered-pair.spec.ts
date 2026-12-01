import { orderedPair, otherOf } from './ordered-pair';

const LOW = '01900000-0000-7000-8000-00000000000a';
const HIGH = '01900000-0000-7000-8000-00000000000b';

describe('orderedPair', () => {
  it('stores the pair in the same order whoever acts', () => {
    expect(orderedPair(LOW, HIGH)).toEqual({ diverAId: LOW, diverBId: HIGH });
    expect(orderedPair(HIGH, LOW)).toEqual({ diverAId: LOW, diverBId: HIGH });
  });

  it('compares the canonical (lowercase) ids', () => {
    expect(orderedPair(HIGH.toUpperCase(), LOW)).toEqual({ diverAId: LOW, diverBId: HIGH });
  });

  it('refuses the same diver twice, whatever the case', () => {
    expect(() => orderedPair(LOW, LOW.toUpperCase())).toThrow('two distinct divers');
  });

  it('gives the other diver of the pair', () => {
    const pair = orderedPair(LOW, HIGH);

    expect(otherOf(pair, LOW)).toBe(HIGH);
    expect(otherOf(pair, HIGH)).toBe(LOW);
  });
});
