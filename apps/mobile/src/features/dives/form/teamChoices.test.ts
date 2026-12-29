import { meResponse } from '@/features/auth/testing/sessionFixtures';

import { toLoggedDive, toSelfMember } from '../toLoggedDive';
import { LOCAL_DIVES } from '../testing/localDives';
import { searchDivers, splitFullName, teamChoicesOf } from './teamChoices';

const self = toSelfMember(meResponse().diver);
const choices = teamChoicesOf(LOCAL_DIVES.map((dive) => toLoggedDive(dive, self)));

it('offers the divers of the log, most frequent first, without the diver', () => {
  expect(choices.divers.map(({ member, count }) => [member.id, count])).toEqual([
    ['b1', 2],
    ['b2', 1],
  ]);
  expect([...choices.levels]).toEqual([['b1', 'N3']]);
});

it.each([
  ['ines', ['b2']],
  ['ber LUC', ['b1']],
  ['lucas moreau', []],
  ['  ', []],
])('finds « %s »', (query, ids) => {
  expect(searchDivers(choices.divers, query).map(({ member }) => member.id)).toEqual(ids);
});

it('splits a name typed in one go', () => {
  expect(splitFullName(' élise  de la Tour ')).toEqual({
    firstName: 'Élise',
    lastName: 'de la Tour',
  });
  expect(splitFullName('élise marchand').lastName).toBe('Marchand');
  expect(splitFullName('')).toEqual({ firstName: '', lastName: '' });
});
