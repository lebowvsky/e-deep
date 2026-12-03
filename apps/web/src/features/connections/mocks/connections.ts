// Marine's connections in the mockups (connections.jsx), for the dev `?state=` forcing and the
// tests. Never imported by the code of the feature outside of them.
import type {
  BlockedDiver,
  BuddyListItem,
  ConnectionsResponse,
  ConnectionView,
  DiverCard,
} from '@e-deep/shared';
import type { BuddiesData, InviteState } from '../types';

export const LUCAS: DiverCard = {
  id: 'd-lb',
  firstName: 'Lucas',
  lastName: 'Bernard',
  avatarUrl: null,
};
export const THAO: DiverCard = {
  id: 'd-tn',
  firstName: 'Thao',
  lastName: 'Nguyen',
  avatarUrl: null,
};
export const ELISE: DiverCard = {
  id: 'd-em',
  firstName: 'Élise',
  lastName: 'Marchand',
  avatarUrl: null,
};
export const REMI: DiverCard = {
  id: 'd-rp',
  firstName: 'Rémi',
  lastName: 'Pascal',
  avatarUrl: null,
};
export const SOFIA: DiverCard = {
  id: 'd-sb',
  firstName: 'Sofia',
  lastName: 'Barros',
  avatarUrl: null,
};
export const JULIEN: DiverCard = {
  id: 'd-jk',
  firstName: 'Julien',
  lastName: 'Kervella',
  avatarUrl: null,
};
export const BLOCKED: DiverCard = {
  id: 'd-xx',
  firstName: 'Paul',
  lastName: 'Martin',
  avatarUrl: null,
};

const accepted = (
  diver: DiverCard,
  acceptedAt: string,
  linkedBuddyId: string | null,
): ConnectionView => ({
  diver,
  status: 'accepted',
  requestedByMe: true,
  createdAt: acceptedAt,
  acceptedAt,
  linkedBuddyId,
});

const pending = (diver: DiverCard, createdAt: string, requestedByMe: boolean): ConnectionView => ({
  diver,
  status: 'pending',
  requestedByMe,
  createdAt,
  acceptedAt: null,
  linkedBuddyId: null,
});

export const MOCK_CONNECTIONS: ConnectionsResponse = {
  accepted: [
    accepted(LUCAS, '2026-03-14T10:00:00.000Z', 'b-lb'),
    accepted(THAO, '2026-04-02T10:00:00.000Z', 'b-tn'),
    accepted(ELISE, '2026-12-02T10:00:00.000Z', null),
  ],
  received: [pending(REMI, '2026-12-01T09:00:00.000Z', false)],
  sent: [pending(SOFIA, '2026-11-28T18:00:00.000Z', true)],
};

const LUCAS_CONTACT: BuddyListItem = {
  id: 'b-lb',
  firstName: 'Lucas',
  lastName: 'Bernard',
  linkedDiverId: LUCAS.id,
  diveCount: 24,
};

export const MOCK_BUDDIES: BuddyListItem[] = [
  LUCAS_CONTACT,
  { id: 'b-tn', firstName: 'Thao', lastName: 'Nguyen', linkedDiverId: THAO.id, diveCount: 18 },
  { id: 'b-em', firstName: 'Elise', lastName: 'Marchand', linkedDiverId: null, diveCount: 11 },
  { id: 'b-cd', firstName: 'Camille', lastName: 'Durand', linkedDiverId: null, diveCount: 4 },
];

export const MOCK_BLOCKED: BlockedDiver[] = [
  { diver: BLOCKED, blockedAt: '2026-10-20T10:00:00.000Z' },
];

export const MOCK_INVITE_URL =
  'https://edeep.example/invite/Qm8rT2xV9kL4pZ7wQm8rT2xV9kL4pZ7wQm8rT2x';

const EMPTY: ConnectionsResponse = { accepted: [], received: [], sent: [] };

/** `/buddies?state=…` (dev): the page as the mockups show it, or with nothing yet. */
export const mockBuddiesStates: Record<'empty' | 'ready', BuddiesData> = {
  ready: {
    connections: MOCK_CONNECTIONS,
    blocked: MOCK_BLOCKED,
    buddies: MOCK_BUDDIES,
    contactsState: { status: 'ready' },
    invite: { status: 'ready', value: MOCK_INVITE_URL },
    profile: { handle: 'marine_rsu', discoverable: false },
  },
  empty: {
    connections: EMPTY,
    blocked: [],
    buddies: [],
    contactsState: { status: 'ready' },
    invite: { status: 'ready', value: MOCK_INVITE_URL },
    profile: { handle: null, discoverable: false },
  },
};

const noop = () => undefined;

/** `/invite/:token?state=…` (dev): every screen of the invitation (captures 66 to 70). */
export const mockInviteStates = {
  loading: { status: 'loading' },
  confirm: { status: 'confirm', diver: LUCAS },
  connected: {
    status: 'connected',
    diver: ELISE,
    suggestion: null,
    linked: false,
    contactsReady: true,
  },
  'connected-suggestion': {
    status: 'connected',
    diver: LUCAS,
    suggestion: { ...LUCAS_CONTACT, linkedDiverId: null },
    linked: false,
    contactsReady: true,
  },
  already: { status: 'already', diver: LUCAS, since: '2026-03-14T10:00:00.000Z' },
  invalid: { status: 'invalid' },
  throttled: { status: 'throttled' },
  error: { status: 'error', retry: noop },
} as const satisfies Record<string, InviteState>;

export type ForcedInviteState = keyof typeof mockInviteStates;
