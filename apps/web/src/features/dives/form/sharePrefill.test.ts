import type { BuddyListItem, SharePrefill } from '@e-deep/shared';
import { describe, expect, it } from 'vitest';
import { shareDiveValues } from './sharePrefill';

const REVELLATA = { latitude: 42.5794, longitude: 8.7253 };

function prefill(overrides: Partial<SharePrefill> = {}): SharePrefill {
  return {
    sender: { firstName: 'Lucas', lastName: 'Bernard', avatarUrl: null },
    event: {
      // 09:40 in Calvi (UTC+2).
      startedAt: '2026-04-11T07:40:00.000Z',
      utcOffsetMinutes: 120,
      entryType: 'BOAT',
      timeOfDay: 'DAY',
      weather: 'SUNNY',
      airTemperatureC: 19.5,
      seaState: 'CALM',
      currentStrength: 'WEAK',
      diveCenter: 'Calvi Plongée',
    },
    site: {
      name: 'Pointe de la Revellata',
      locality: 'Calvi',
      region: 'Corse',
      area: 'Méditerranée',
      ...REVELLATA,
      type: 'tombant',
    },
    team: [
      { diverId: 'd-lb', firstName: 'Lucas', lastName: 'Bernard' },
      { diverId: 'd-tn', firstName: 'Thao', lastName: null },
    ],
    ...overrides,
  };
}

const contact = (overrides: Partial<BuddyListItem>): BuddyListItem => ({
  id: 'b-lb',
  firstName: 'Lucas',
  lastName: 'Bernard',
  linkedDiverId: 'd-lb',
  diveCount: 12,
  ...overrides,
});

let drawn = 0;
const newId = () => {
  drawn += 1;
  return `new-${drawn}`;
};

describe('shareDiveValues', () => {
  it('takes the event in the dive’s own time and leaves the measures empty', () => {
    const values = shareDiveValues(prefill(), { sites: [], buddies: [], newId });
    expect(values).toMatchObject({
      date: '2026-04-11',
      entryTime: '09:40',
      exitTime: '',
      durationMin: '',
      maxDepthM: '',
      entryType: 'BOAT',
      timeOfDay: 'DAY',
      weather: 'SUNNY',
      airTemperatureC: '19,5',
      seaState: 'CALM',
      currentStrength: 'WEAK',
      diveCenter: 'Calvi Plongée',
      tankVolumeL: '',
      notes: '',
    });
  });

  it('picks my site when it matches (same name, within 200 m)', () => {
    const sites = [{ id: 's-rev', name: 'pointe de la revellata', position: REVELLATA }];
    const { site } = shareDiveValues(prefill(), { sites, buddies: [], newId });
    expect(site).toStrictEqual({ id: 's-rev', name: 'pointe de la revellata' });
  });

  it('creates the site with its place when none of mine matches', () => {
    const sites = [
      { id: 's-far', name: 'Pointe de la Revellata', position: { latitude: 43, longitude: 5 } },
    ];
    const { site } = shareDiveValues(prefill(), { sites, buddies: [], newId });
    expect(site).toStrictEqual({
      id: null,
      name: 'Pointe de la Revellata',
      details: {
        locality: 'Calvi',
        region: 'Corse',
        area: 'Méditerranée',
        latitude: REVELLATA.latitude,
        longitude: REVELLATA.longitude,
        type: 'tombant',
      },
    });
  });

  it('takes my contact linked to a member, else a new contact linked to them', () => {
    const { team } = shareDiveValues(prefill(), {
      sites: [],
      // Same name, linked to nobody: not the member's contact.
      buddies: [
        contact({}),
        contact({ id: 'b-other', firstName: 'Thao', lastName: 'Nguyen', linkedDiverId: null }),
      ],
      newId: () => 'k-tn',
    });
    expect(team).toStrictEqual([
      { key: 'b-lb', id: 'b-lb', firstName: 'Lucas', lastName: 'Bernard', level: '' },
      // No last name in the profile: left to enter, the form asks for it.
      { key: 'k-tn', id: null, firstName: 'Thao', lastName: '', level: '', linkedDiverId: 'd-tn' },
    ]);
  });
});
