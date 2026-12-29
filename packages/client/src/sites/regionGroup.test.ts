import { describe, expect, it } from 'vitest';
import { regionGroupOf } from './regionGroup';

describe('regionGroupOf', () => {
  it('keeps the broadest part of the place', () => {
    expect(regionGroupOf('Calvi · Corse')).toBe('Corse');
    expect(regionGroupOf('Corse')).toBe('Corse');
  });

  it('gives nothing for a place that is not entered', () => {
    expect(regionGroupOf(null)).toBeNull();
    expect(regionGroupOf(' · ')).toBeNull();
  });
});
