import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId } from './newId';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newId', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('draws a UUIDv7, a new one on each call', () => {
    const first = newId();
    expect(first).toMatch(UUID_V7);
    expect(newId()).not.toBe(first);
  });

  it('stamps it with the current time', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 15, 10, 0, 0), toFake: ['Date'] });
    const hexTime = Date.UTC(2026, 11, 15, 10, 0, 0).toString(16).padStart(12, '0');
    expect(newId().replace('-', '').slice(0, 12)).toBe(hexTime);
  });
});
