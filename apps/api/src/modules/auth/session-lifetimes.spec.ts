import {
  SESSION_LIFETIMES,
  WEB_SHORT_SESSION_ABSOLUTE_MS,
  absoluteLifetimeMs,
  isPersistentSession,
} from './session-lifetimes';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const CREATED_AT = new Date('2026-12-15T10:00:00.000Z');

function after(ms: number): Date {
  return new Date(CREATED_AT.getTime() + ms);
}

describe('session lifetimes', () => {
  it('gives each audience its idle window, absolute lifetime and touch interval (D33, D42, D53)', () => {
    expect(SESSION_LIFETIMES).toEqual({
      web: { idleMs: 30 * DAY, absoluteMs: 180 * DAY, touchIntervalMs: HOUR },
      admin: { idleMs: 30 * MINUTE, absoluteMs: 8 * HOUR, touchIntervalMs: MINUTE },
      mobile: { idleMs: 90 * DAY, absoluteMs: 180 * DAY, touchIntervalMs: HOUR },
    });
    expect(WEB_SHORT_SESSION_ABSOLUTE_MS).toBe(DAY);
  });

  describe('absoluteLifetimeMs', () => {
    it.each([
      ['web', true, 180 * DAY],
      ['web', false, DAY],
      ['admin', true, 8 * HOUR],
      ['admin', false, 8 * HOUR],
      ['mobile', true, 180 * DAY],
      ['mobile', false, 180 * DAY],
    ] as const)('%s, rememberMe=%s → %i ms', (audience, rememberMe, lifetime) => {
      expect(absoluteLifetimeMs(audience, rememberMe)).toBe(lifetime);
    });
  });

  describe('isPersistentSession', () => {
    it.each([
      ['web', 180 * DAY, true],
      ['web', DAY + 1, true],
      ['web', DAY, false],
      ['admin', 8 * HOUR, false],
      ['admin', 180 * DAY, false],
      ['mobile', 180 * DAY, false],
      ['mobile', DAY, false],
    ] as const)('%s, lifetime %i ms → %s', (audience, lifetime, persistent) => {
      expect(isPersistentSession(audience, CREATED_AT, after(lifetime))).toBe(persistent);
    });
  });
});
