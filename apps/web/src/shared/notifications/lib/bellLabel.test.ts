import { describe, expect, it } from 'vitest';
import { bellAnnouncement, bellLabel } from './bellLabel';

describe('bellLabel', () => {
  it('says nothing more than « Notifications » at 0', () => {
    expect(bellLabel(0)).toBe('Notifications');
  });

  it('gives the count otherwise', () => {
    expect(bellLabel(1)).toBe('Notifications, 1 en attente');
    expect(bellLabel(3)).toBe('Notifications, 3 en attente');
  });
});

describe('bellAnnouncement', () => {
  it('agrees with the count', () => {
    expect(bellAnnouncement(0)).toBe('Aucune notification en attente');
    expect(bellAnnouncement(1)).toBe('1 notification en attente');
    expect(bellAnnouncement(2)).toBe('2 notifications en attente');
  });
});
