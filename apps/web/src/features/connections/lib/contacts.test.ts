import type { BuddyListItem } from '@e-deep/shared';
import { describe, expect, it } from 'vitest';
import { ELISE, LUCAS, MOCK_BUDDIES, MOCK_CONNECTIONS } from '../mocks/connections';
import {
  contactChoices,
  isSameName,
  linkedContactOf,
  nextFocusId,
  shortInviteLink,
  suggestedContact,
} from './contacts';

const contact = (overrides: Partial<BuddyListItem>): BuddyListItem => ({
  id: 'b-x',
  firstName: 'Élise',
  lastName: 'Marchand',
  linkedDiverId: null,
  diveCount: 3,
  ...overrides,
});

describe('isSameName', () => {
  it('ignores case, accents and extra spaces', () => {
    expect(isSameName(ELISE, { firstName: 'elise ', lastName: 'MARCHAND' })).toBe(true);
    expect(isSameName(ELISE, { firstName: 'Elsa', lastName: 'Marchand' })).toBe(false);
  });

  it('compares a profile without a last name to the first name alone', () => {
    expect(
      isSameName({ firstName: 'Rémi', lastName: null }, { firstName: 'Remi', lastName: '' }),
    ).toBe(true);
  });
});

describe('suggestedContact', () => {
  it('finds the contact of the same name, free to link', () => {
    expect(suggestedContact(MOCK_BUDDIES, ELISE)?.id).toBe('b-em');
  });

  it('never suggests a contact linked to another connection', () => {
    expect(suggestedContact([contact({ linkedDiverId: 'someone' })], ELISE)).toBeNull();
  });
});

describe('contactChoices', () => {
  it('puts the suggested contact first, tagged, and disables the ones linked elsewhere', () => {
    const choices = contactChoices(MOCK_BUDDIES, ELISE, MOCK_CONNECTIONS.accepted);

    expect(choices.map(({ id }) => id)).toEqual(['b-em', 'b-lb', 'b-tn', 'b-cd']);
    expect(choices[0]).toMatchObject({ tag: 'Suggéré', disabled: false });
    expect(choices[1]).toMatchObject({
      disabled: true,
      description: 'Déjà associé à Lucas Bernard',
    });
    expect(choices[3]).toMatchObject({
      disabled: false,
      description: 'Ton contact · 4 plongées ensemble',
    });
  });

  it('lists the current contact of the connection as not choosable', () => {
    const [current] = contactChoices(MOCK_BUDDIES, LUCAS, MOCK_CONNECTIONS.accepted);
    expect(current).toMatchObject({ id: 'b-lb', disabled: true, tag: undefined });
  });
});

describe('linkedContactOf', () => {
  it('finds the linked contact, or nothing', () => {
    const [lucas, , elise] = MOCK_CONNECTIONS.accepted;
    expect(lucas && linkedContactOf(lucas, MOCK_BUDDIES)?.id).toBe('b-lb');
    expect(elise && linkedContactOf(elise, MOCK_BUDDIES)).toBeNull();
  });
});

describe('shortInviteLink', () => {
  it('keeps the path of the link', () => {
    expect(shortInviteLink('https://edeep.example/invite/Qm8r')).toBe('…/invite/Qm8r');
  });
});

describe('nextFocusId', () => {
  it('moves to the next row, else the previous one, else nothing', () => {
    expect(nextFocusId(['a', 'b', 'c'], 'b')).toBe('c');
    expect(nextFocusId(['a', 'b', 'c'], 'c')).toBe('b');
    expect(nextFocusId(['a'], 'a')).toBeNull();
  });
});
