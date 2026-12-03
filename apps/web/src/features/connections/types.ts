import type { BlockedDiver, BuddyListItem, ConnectionsResponse, DiverCard } from '@e-deep/shared';

/** Something read on its own, which its card shows loading, failed or ready. */
export type Loadable<T> =
  { status: 'loading' } | { status: 'error'; retry: () => void } | { status: 'ready'; value: T };

/** Where the list of contacts stands (`GET /api/buddies`). */
export type ContactsState =
  { status: 'loading' } | { status: 'error'; retry: () => void } | { status: 'ready' };

/** The pseudo of the diver and whether it can be found (`GET /api/me`). */
export interface HandleProfile {
  handle: string | null;
  discoverable: boolean;
}

/** What `/buddies` shows once its lists are read. */
export interface BuddiesData {
  connections: ConnectionsResponse;
  blocked: BlockedDiver[];
  /** The contacts of the dive team; empty while they load (the rows say less meanwhile). */
  buddies: BuddyListItem[];
  /** Whether `buddies` is known: linking a contact waits for it (never « none » by mistake). */
  contactsState: ContactsState;
  /** The link of the QR. */
  invite: Loadable<string>;
  profile: HandleProfile;
}

export type BuddiesPageState =
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | ({ status: 'ready' } & BuddiesData);

/** `/invite/:token`, from the preview of the invitation to the contact linked. */
export type InviteState =
  | { status: 'loading' }
  /** No such invitation (unknown, rotated, mine, blocked: one screen for every reason). */
  | { status: 'invalid' }
  | { status: 'throttled' }
  | { status: 'error'; retry: () => void }
  | { status: 'confirm'; diver: DiverCard }
  | {
      status: 'connected';
      diver: DiverCard;
      /** A contact of the same name, free to link; `null` → « Créer un contact ». */
      suggestion: BuddyListItem | null;
      /** The connection already has a contact (linked before). */
      linked: boolean;
      /** The contacts are read: until then, neither a suggestion nor a creation is offered. */
      contactsReady: boolean;
    }
  | { status: 'already'; diver: DiverCard; since: string | null };
