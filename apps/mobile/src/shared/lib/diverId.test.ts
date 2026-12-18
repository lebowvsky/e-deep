import { assertDiverId, InvalidDiverIdError, isDiverId } from './diverId';

describe('isDiverId', () => {
  it('accepts a lowercase UUID', () => {
    expect(isDiverId('0193f3a8-7c2e-7a41-9b2d-5e8f1c3a6d40')).toBe(true);
  });

  it.each([
    '0193F3A8-7C2E-7A41-9B2D-5E8F1C3A6D40',
    '0193f3a8-7c2e-7a41-9b2d-5e8f1c3a6d4',
    '../0193f3a8-7c2e-7a41-9b2d-5e8f1c3a6d40',
    '0193f3a8-7c2e-7a41-9b2d-5e8f1c3a6d40.db',
    '',
  ])('refuses %p', (value) => {
    expect(isDiverId(value)).toBe(false);
  });
});

describe('assertDiverId', () => {
  it('throws an error that does not quote the value', () => {
    const value = 'diver@example.com';
    expect(() => assertDiverId(value)).toThrow(InvalidDiverIdError);
    expect(() => assertDiverId(value)).not.toThrow(value);
  });
});
