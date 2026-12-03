import type { ShareSummary } from '@e-deep/shared';
import type { MatchableSite } from '@/shared/sites/lib/findMatchingSite';

export interface NotificationsData {
  /** Pending proposals, newest first. */
  shares: ShareSummary[];
  /** Connection requests received (the banner to `/buddies`), 0 while unknown. */
  connectionRequests: number;
  /**
   * « Notifications · N en attente »: the proposals listed plus the connection requests, so that it
   * never disagrees with the list below it (the bell counts the proposals on its own).
   */
  pendingTotal: number;
  /** The diver's sites (« Nouveau site pour toi »); `null` while unknown: no tag rather than a guess. */
  sites: readonly MatchableSite[] | null;
}

export type NotificationsPageState =
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | ({ status: 'ready' } & NotificationsData);
