import { Link } from 'react-router';
import { Icon } from '@/shared/ui/Icon';
import { connectionRequestsText } from '../../lib/messages';
import styles from './ConnectionRequestsBanner.module.scss';

export interface ConnectionRequestsBannerProps {
  /** Connection requests received; nothing at 0. */
  count: number;
}

/** « 1 demande de connexion t'attend · Binômes → » (connections.jsx · RequestsBanner). */
export function ConnectionRequestsBanner({ count }: ConnectionRequestsBannerProps) {
  if (count === 0) return null;
  const { subject, verb } = connectionRequestsText(count);
  return (
    <div className={styles.banner}>
      <Icon name="users" size="lg" className={styles.icon} />
      <p className={styles.text}>
        <strong className={styles.subject}>{subject}</strong> {verb}
      </p>
      <Link to="/buddies" className={styles.link}>
        Binômes
        <Icon name="arrowRight" size="sm" />
      </Link>
    </div>
  );
}
