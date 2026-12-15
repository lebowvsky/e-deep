import { Link, matchPath, useLocation } from 'react-router';
import { cx } from '@/shared/lib/classNames';
import { formatBadgeCount } from '@e-deep/client/format';
import { Icon } from '@/shared/ui/Icon';
import type { NavEntry } from '../navigation';
import styles from './NavItem.module.scss';

export interface NavItemProps {
  entry: NavEntry;
  /** md: sidebar (44px, edge indicator) · lg: drawer (48px, 15px label) */
  size?: 'md' | 'lg';
  /** Accent count after the label (« Notifications 2 »), hidden at 0. */
  count?: number | undefined;
  /** Accessible name that says the count (« Notifications, 2 en attente »), with `count`. */
  countLabel?: string | undefined;
  onNavigate?: () => void;
}

/**
 * Navigation link, active on its page and the pages under it (`aria-current="page"`, as React
 * Router's `NavLink`), and on the other pages of its section (`entry.section`, a site page under
 * « Carte »: `aria-current="location"`).
 */
export function NavItem({ entry, size = 'md', count = 0, countLabel, onNavigate }: NavItemProps) {
  const { pathname } = useLocation();
  const isPage = matchPath({ path: entry.to, end: false }, pathname) !== null;
  const inSection = (entry.section ?? []).some((path) => matchPath(path, pathname) !== null);
  const current = isPage ? 'page' : inSection ? 'location' : undefined;
  return (
    <Link
      to={entry.to}
      onClick={onNavigate}
      aria-current={current}
      aria-label={countLabel}
      className={cx(styles.item, styles[size], current && styles.active)}
    >
      <Icon name={entry.icon} size={size === 'lg' ? 'xl' : 'lg'} />
      <span className={styles.label}>{entry.label}</span>
      {count > 0 && (
        <span className={styles.count} aria-hidden="true">
          {formatBadgeCount(count)}
        </span>
      )}
    </Link>
  );
}
