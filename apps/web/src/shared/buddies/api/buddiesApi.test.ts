import { describe, expect, it } from 'vitest';
import { isBuddyListResponse } from './buddiesApi';

const CONTACT = {
  id: 'b1',
  firstName: 'Lucas',
  lastName: 'Bernard',
  linkedDiverId: null,
  diveCount: 24,
};

describe('isBuddyListResponse', () => {
  it('accepts the contacts, linked or not', () => {
    expect(isBuddyListResponse({ buddies: [CONTACT, { ...CONTACT, linkedDiverId: 'd1' }] })).toBe(
      true,
    );
  });

  it.each([
    ['a count that is not a number', { ...CONTACT, diveCount: '24' }],
    ['a missing last name', { ...CONTACT, lastName: null }],
  ])('refuses %s', (_label, contact) => {
    expect(isBuddyListResponse({ buddies: [contact] })).toBe(false);
  });
});
