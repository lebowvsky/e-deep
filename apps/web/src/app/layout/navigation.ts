import type { IconName } from '@/shared/ui/Icon';

export interface NavEntry {
  to: string;
  label: string;
  icon: IconName;
  /** Other pages of the section, shown under this entry (a site page under « Carte »). */
  section?: readonly string[];
  /** The entry shows the bell's count (D81). */
  showsNotifications?: boolean;
}

/** Main navigation — 4 entries max (Hick, design/README.md § 7). */
export const NAV_ENTRIES: readonly NavEntry[] = [
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { to: '/dives', label: 'Mes plongées', icon: 'dives' },
  { to: '/map', label: 'Carte', icon: 'map', section: ['/sites/:siteId'] },
  { to: '/stats', label: 'Statistiques', icon: 'stats' },
];

/** « Binômes » group (connections.jsx · NAV_SOCIAL): « Notifications » carries the bell's count. */
export const SOCIAL_NAV_ENTRIES: readonly NavEntry[] = [
  { to: '/buddies', label: 'Binômes', icon: 'users' },
  { to: '/notifications', label: 'Notifications', icon: 'bell', showsNotifications: true },
];

export const MAIN_NAV_LABEL = 'Navigation principale';
