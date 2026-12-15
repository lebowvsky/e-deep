import { describe, expect, it } from 'vitest';
import { uuidv7, type FillRandom } from './uuidv7';

/** Fills with `values`, in order (missing ones as 0). */
const fillWith =
  (...values: number[]): FillRandom =>
  (bytes) => {
    bytes.forEach((_, index) => {
      bytes[index] = values[index] ?? 0;
    });
    return bytes;
  };

const zeros = fillWith();
const ones: FillRandom = (bytes) => bytes.fill(0xff);

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('uuidv7', () => {
  it('matches the example of RFC 9562 (appendix A.6)', () => {
    // 2022-02-22T19:22:22Z, rand_a 0xCC3, rand_b 0x18C4DC0C0C07398F.
    const random = fillWith(0x0c, 0xc3, 0x18, 0xc4, 0xdc, 0x0c, 0x0c, 0x07, 0x39, 0x8f);
    expect(uuidv7(Date.UTC(2022, 1, 22, 19, 22, 22), random)).toBe(
      '017f22e2-79b0-7cc3-98c4-dc0c0c07398f',
    );
  });

  it('sets the version to 7 and the variant to 10, whatever the random bytes', () => {
    for (const fill of [zeros, ones]) {
      const id = uuidv7(1_700_000_000_000, fill);
      expect(id).toMatch(UUID_V7);
      expect(id[14]).toBe('7');
      expect(['8', 'b']).toContain(id[19]);
    }
  });

  it('writes the time in the first 48 bits', () => {
    expect(uuidv7(0, zeros)).toBe('00000000-0000-7000-8000-000000000000');
    expect(uuidv7(2 ** 48 - 1, ones)).toBe('ffffffff-ffff-7fff-bfff-ffffffffffff');
  });

  it('orders the ids of distinct milliseconds, whatever their random bits', () => {
    const times = [0, 1, 255, 256, 1_700_000_000_000, 1_700_000_000_001, 2 ** 48 - 1];
    const ids = times.map((now, index) => uuidv7(now, index % 2 === 0 ? ones : zeros));
    expect([...ids].sort()).toEqual(ids);
  });

  it('takes its randomness from the injected source only, 10 bytes after the time', () => {
    const lengths: number[] = [];
    const random: FillRandom = (bytes) => {
      lengths.push(bytes.length);
      return fillWith(1, 2, 3, 4, 5, 6, 7, 8, 9, 10)(bytes);
    };
    const first = uuidv7(1_700_000_000_000, random);
    expect(uuidv7(1_700_000_000_000, random)).toBe(first);
    expect(lengths).toEqual([10, 10]);
    expect(first.slice(14)).toBe('7102-8304-05060708090a');
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 48])(
    'refuses a time the field cannot hold (%s)',
    (now) => {
      expect(() => uuidv7(now, zeros)).toThrow(RangeError);
    },
  );
});
