import { describe, expect, it } from 'vitest';
import { findMatchingSite, type MatchableSite } from './findMatchingSite';

const REVELLATA = { latitude: 42.5794, longitude: 8.7253 };

const site = (id: string, name: string, position: MatchableSite['position']) => ({
  id,
  name,
  position,
});

describe('findMatchingSite', () => {
  const mine = [
    site('s1', 'Pointe de la Revellata', REVELLATA),
    site('s2', 'Grand Congloué', null),
  ];

  it('finds the site of the same name within 200 m', () => {
    // About 110 m north.
    const target = {
      name: 'Pointe de la Revellata',
      position: { ...REVELLATA, latitude: 42.5804 },
    };
    expect(findMatchingSite(target, mine)?.id).toBe('s1');
  });

  it('keeps apart two sites of the same name too far from each other', () => {
    const target = { name: 'Pointe de la Revellata', position: { latitude: 43.2, longitude: 5.3 } };
    expect(findMatchingSite(target, mine)).toBeNull();
  });

  it('matches by name alone when either position is missing', () => {
    expect(findMatchingSite({ name: 'Grand Congloué', position: REVELLATA }, mine)?.id).toBe('s2');
    expect(findMatchingSite({ name: 'Pointe de la Revellata', position: null }, mine)?.id).toBe(
      's1',
    );
  });

  it('ignores case, accents and surrounding spaces', () => {
    expect(findMatchingSite({ name: '  grand congloue ', position: null }, mine)?.id).toBe('s2');
  });

  it('finds nothing for another name', () => {
    expect(findMatchingSite({ name: 'La Gabinière', position: null }, mine)).toBeNull();
  });
});
