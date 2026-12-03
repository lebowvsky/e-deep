// Proposals of the mockups (connections.jsx · SHARES), for `?state=` (dev) and the tests.
import type { ShareSummary } from '@e-deep/shared';
import type { NotificationsData } from '../types';

const HOUR_MS = 3_600_000;

/** « il y a 2 h » and « hier » whenever the page is opened. */
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

export const MOCK_SHARES: ShareSummary[] = [
  {
    id: 'sh-lb',
    sender: { firstName: 'Lucas', lastName: 'Bernard', avatarUrl: null },
    // Sat 11 Apr 2026, 09:40 in Calvi (UTC+2).
    startedAt: '2026-04-11T07:40:00.000Z',
    utcOffsetMinutes: 120,
    siteName: 'Pointe de la Revellata',
    site: {
      name: 'Pointe de la Revellata',
      locality: 'Calvi',
      region: 'Corse',
      latitude: 42.583,
      longitude: 8.725,
    },
    entryType: 'BOAT',
    seaState: 'CALM',
    diveCenter: 'Calvi Plongée',
    team: [
      { diverId: 'd-lb', firstName: 'Lucas', lastName: 'Bernard' },
      { diverId: 'd-tn', firstName: 'Thao', lastName: 'Nguyen' },
    ],
    createdAt: ago(2 * HOUR_MS),
  },
  {
    id: 'sh-em',
    sender: { firstName: 'Élise', lastName: 'Marchand', avatarUrl: null },
    // Sun 5 Apr 2026, 14:10 in Marseille (UTC+2).
    startedAt: '2026-04-05T12:10:00.000Z',
    utcOffsetMinutes: 120,
    siteName: 'Grand Congloué',
    site: {
      name: 'Grand Congloué',
      locality: 'Riou',
      region: 'Marseille',
      latitude: 43.1777,
      longitude: 5.4038,
    },
    entryType: 'BOAT',
    seaState: 'SLIGHT',
    diveCenter: null,
    team: [{ diverId: 'd-em', firstName: 'Élise', lastName: 'Marchand' }],
    createdAt: ago(26 * HOUR_MS),
  },
];

/** The diver's sites: the Revellata is known, the Grand Congloué is not. */
export const MOCK_KNOWN_SITES = [
  { name: 'Pointe de la Revellata', position: { latitude: 42.583, longitude: 8.725 } },
];

export const mockNotificationsStates: Record<'ready' | 'empty', NotificationsData> = {
  ready: {
    shares: MOCK_SHARES,
    connectionRequests: 1,
    pendingTotal: MOCK_SHARES.length + 1,
    sites: MOCK_KNOWN_SITES,
  },
  empty: { shares: [], connectionRequests: 0, pendingTotal: 0, sites: MOCK_KNOWN_SITES },
};
