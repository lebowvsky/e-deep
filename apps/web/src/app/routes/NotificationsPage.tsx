import { NotificationsReady } from '@/features/shares/components/NotificationsReady';
import { SharesError } from '@/features/shares/components/SharesError';
import { SharesSkeleton } from '@/features/shares/components/SharesSkeleton';
import { useNotificationsPage } from '@/features/shares/hooks/useNotificationsPage';
import { NOTIFICATIONS_TITLE_ID } from '@/features/shares/lib/focusTargets';
import { pageTitle } from '@/shared/config/app';
import { Overline } from '@/shared/ui/Overline';
import styles from './NotificationsPage.module.scss';

/**
 * `/notifications` (design/pages/binomes-notifications.md, captures 71 to 74): the dive proposals
 * waiting for an answer, and the connection requests that wait on `/buddies`.
 */
export function NotificationsPage() {
  const state = useNotificationsPage();
  return (
    <div className={styles.page}>
      <title>{pageTitle('Notifications')}</title>
      <header className={styles.header}>
        <Overline tone="accent" className={styles.overline}>
          {state.status === 'ready'
            ? `Notifications · ${state.pendingTotal} en attente`
            : 'Notifications'}
        </Overline>
        <h1 id={NOTIFICATIONS_TITLE_ID} className={styles.title} tabIndex={-1}>
          Notifications
        </h1>
        <p className={styles.subtitle}>
          Les plongées où tes binômes connectés t’ont ajouté à leur palanquée. Ajoute-les à ton
          carnet en une étape, ou ignore-les.
        </p>
      </header>
      <div className={styles.content}>
        {state.status === 'loading' && <SharesSkeleton />}
        {state.status === 'error' && <SharesError onRetry={state.retry} />}
        {state.status === 'ready' && <NotificationsReady data={state} />}
      </div>
    </div>
  );
}
