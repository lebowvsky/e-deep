import { Outlet } from 'react-router';
import { Brand } from '@/shared/ui/Brand';
import styles from './InviteLayout.module.scss';

/**
 * Frame of `/invite/:token` (connections.jsx · InviteDesktop, InviteMobile): the logo, the card in
 * the middle, nothing of the app around it (no sidebar, no top bar): one decision to take.
 */
export function InviteLayout() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Brand />
      </header>
      <main id="main-content" className={styles.main} tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
