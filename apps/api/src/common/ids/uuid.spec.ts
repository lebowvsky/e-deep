import { canonicalUuids, isSameUuid, isUuidV7, normalizeUuid } from './uuid';

const ID = '01900000-0000-7000-8000-0000000000ab';

describe('normalizeUuid', () => {
  it('spells a UUID in lowercase, the form PostgreSQL returns', () => {
    expect(normalizeUuid(ID.toUpperCase())).toBe(ID);
    expect(normalizeUuid(ID)).toBe(ID);
  });
});

describe('isSameUuid', () => {
  it('compares two UUIDs whatever their case', () => {
    expect(isSameUuid(ID, ID.toUpperCase())).toBe(true);
    expect(isSameUuid(ID, '01900000-0000-7000-8000-0000000000ac')).toBe(false);
  });
});

describe('canonicalUuids', () => {
  it('normalises, deduplicates and sorts the ids', () => {
    const second = '01900000-0000-7000-8000-0000000000b1';
    expect(canonicalUuids([second.toUpperCase(), ID, second, ID.toUpperCase()])).toEqual([
      ID,
      second,
    ]);
  });
});

describe('isUuidV7', () => {
  it('accepts a UUIDv7, whatever its case and variant digit', () => {
    expect(isUuidV7(ID)).toBe(true);
    expect(isUuidV7(ID.toUpperCase())).toBe(true);
    for (const variant of ['8', '9', 'a', 'b', 'B']) {
      expect(isUuidV7(`01900000-0000-7000-${variant}000-0000000000ab`)).toBe(true);
    }
  });

  it('refuses the other versions, a wrong variant and anything but a UUID', () => {
    expect(isUuidV7('0f8fad5b-d9cb-469f-a165-70867728950e')).toBe(false); // v4
    expect(isUuidV7('01900000-0000-1000-8000-0000000000ab')).toBe(false); // v1
    expect(isUuidV7('01900000-0000-7000-c000-0000000000ab')).toBe(false); // variant 110
    expect(isUuidV7('01900000-0000-7000-7000-0000000000ab')).toBe(false); // variant 0
    expect(isUuidV7('00000000-0000-0000-0000-000000000000')).toBe(false); // nil
    expect(isUuidV7(`${ID}0`)).toBe(false);
    expect(isUuidV7(` ${ID}`)).toBe(false);
    expect(isUuidV7('019000000000700080000000000000ab')).toBe(false); // no hyphens
    expect(isUuidV7('')).toBe(false);
  });
});
