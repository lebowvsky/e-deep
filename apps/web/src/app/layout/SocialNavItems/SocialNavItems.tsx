import { useNotificationsCount } from '@/shared/notifications/hooks/useNotificationsCount';
import { bellLabel } from '@/shared/notifications/lib/bellLabel';
import { SOCIAL_NAV_ENTRIES } from '../navigation';
import { NavItem, type NavItemProps } from '../NavItem';

export type SocialNavItemsProps = Pick<NavItemProps, 'size' | 'onNavigate'>;

/** The « Binômes » group of the sidebar and the drawer, « Notifications » with the bell's count. */
export function SocialNavItems({ size, onNavigate }: SocialNavItemsProps) {
  const total = useNotificationsCount()?.total ?? 0;
  return SOCIAL_NAV_ENTRIES.map((entry) => (
    <NavItem
      key={entry.to}
      entry={entry}
      {...(size === undefined ? {} : { size })}
      {...(onNavigate === undefined ? {} : { onNavigate })}
      {...(entry.showsNotifications ? { count: total, countLabel: bellLabel(total) } : {})}
    />
  ));
}
