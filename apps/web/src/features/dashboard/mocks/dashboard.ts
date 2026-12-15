// DiveLog — Mock dashboard data (mirrors the mockups 1:1).
// Same shape as the future GET /api/dashboard: swap the data source, keep the types.
import type { Buddy, DashboardPayload, DashboardState, User } from '@/features/dashboard/types';
import type { DiveMember } from '@e-deep/client/model';

export const mockUser: User = {
  id: 'u1',
  firstName: 'Marine',
  lastName: 'Rousseau',
  level: 'N2',
  federation: 'FFESSM',
};

const buddies: Buddy[] = [
  {
    id: 'b1',
    initials: 'LB',
    firstName: 'Lucas',
    lastName: 'Bernard',
    sharedDives: 24,
    accentColor: '#3a5a82',
  },
  {
    id: 'b2',
    initials: 'TN',
    firstName: 'Thao',
    lastName: 'Nguyen',
    sharedDives: 18,
    accentColor: '#2a6a6a',
  },
  {
    id: 'b3',
    initials: 'EM',
    firstName: 'Élise',
    lastName: 'Marchand',
    sharedDives: 11,
    accentColor: '#5a3a7a',
  },
  {
    id: 'b4',
    initials: 'RP',
    firstName: 'Rémi',
    lastName: 'Pascal',
    sharedDives: 9,
    accentColor: '#3a7a5a',
  },
  {
    id: 'b5',
    initials: 'SB',
    firstName: 'Sofia',
    lastName: 'Barros',
    sharedDives: 6,
    accentColor: '#7a5a3a',
  },
  {
    id: 'b6',
    initials: 'JK',
    firstName: 'Julien',
    lastName: 'Kervella',
    sharedDives: 4,
    accentColor: '#3a4a7a',
  },
];

export const mockPayload: DashboardPayload = {
  user: mockUser,
  stats: {
    totalDives: 127,
    totalUnderwaterMinutes: 84 * 60 + 23,
    maxDepthEver: { depthM: 42, site: 'Pointe de la Revellata', date: '2025-09-08' },
    sitesVisited: 23,
    divesPerMonth: [
      { month: 'mai', count: 2 },
      { month: 'juin', count: 4 },
      { month: 'juil', count: 7 },
      { month: 'août', count: 9 },
      { month: 'sept', count: 11 },
      { month: 'oct', count: 6 },
      { month: 'nov', count: 3 },
      { month: 'déc', count: 1 },
      { month: 'janv', count: 0 },
      { month: 'févr', count: 2 },
      { month: 'mars', count: 3 },
      { month: 'avr', count: 4 },
    ],
    recentMonthDelta: 3,
    mainArea: { name: 'Méditerranée', mapTitle: 'Méditerranée occidentale' },
  },
  lastDive: {
    id: 'd1',
    date: '2025-09-08T14:20:00Z',
    site: { id: 's1', name: 'Pointe de la Revellata', region: 'Calvi, Corse' },
    depthMaxM: 42,
    durationMin: 38,
    temperatureC: 14,
    visibilityM: 25,
    gasMix: 'AIR',
    hadDecompression: false,
    stopsOk: true,
    team: [
      { id: mockUser.id, firstName: 'Marine', lastName: 'Rousseau', initials: 'MR', isSelf: true },
      ...buddies
        .slice(0, 2)
        .map(({ id, firstName, lastName, initials, accentColor }): DiveMember => ({
          id,
          firstName,
          lastName,
          initials,
          ...(accentColor === undefined ? {} : { color: accentColor }),
          isSelf: false,
        })),
    ],
  },
  // Positions are illustrative (map placeholder). Counts match the mockup markers.
  sites: [
    {
      id: 's1',
      name: 'Pointe de la Revellata',
      region: 'Corse',
      position: { latitude: 42.58, longitude: 8.72 },
      diveCount: 8,
      maxDepthM: 42,
    },
    {
      id: 's2',
      name: 'Port-Cros — La Gabinière',
      region: 'Var',
      position: { latitude: 42.99, longitude: 6.4 },
      diveCount: 11,
      maxDepthM: 38,
    },
    {
      id: 's3',
      name: 'Les Moyades',
      region: 'Marseille',
      position: { latitude: 43.2, longitude: 5.34 },
      diveCount: 6,
      maxDepthM: 35,
    },
    {
      id: 's4',
      name: 'Sec de la Croix',
      region: 'Var',
      position: { latitude: 43.05, longitude: 6.1 },
      diveCount: 5,
      maxDepthM: 30,
    },
    {
      id: 's5',
      name: 'Cap Roux',
      region: 'Esterel',
      position: { latitude: 43.45, longitude: 6.93 },
      diveCount: 3,
      maxDepthM: 28,
    },
    {
      id: 's6',
      name: 'Le Donator',
      region: 'Porquerolles',
      position: { latitude: 42.98, longitude: 6.23 },
      diveCount: 2,
      maxDepthM: 50,
    },
    {
      id: 's7',
      name: 'Banyuls — Cap Rédéris',
      region: 'Pyrénées-Orientales',
      position: { latitude: 42.47, longitude: 3.16 },
      diveCount: 1,
      maxDepthM: 22,
    },
    {
      id: 's8',
      name: 'Scandola',
      region: 'Corse',
      position: { latitude: 42.37, longitude: 8.55 },
      diveCount: 1,
      maxDepthM: 25,
    },
  ],
  frequentBuddies: buddies,
};

export const mockStates = {
  loading: { status: 'loading' } satisfies DashboardState,
  empty: { status: 'empty', user: mockUser } satisfies DashboardState,
  ready: { status: 'ready', data: mockPayload } satisfies DashboardState,
} as const;
