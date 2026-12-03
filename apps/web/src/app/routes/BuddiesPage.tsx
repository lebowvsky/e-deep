import { BuddiesError } from '@/features/connections/components/BuddiesError';
import { BuddiesReady } from '@/features/connections/components/BuddiesReady';
import { BuddiesSkeleton } from '@/features/connections/components/BuddiesSkeleton';
import { useBuddiesPage } from '@/features/connections/hooks/useBuddiesPage';
import { pageTitle } from '@/shared/config/app';
import { Overline } from '@/shared/ui/Overline';
import styles from './BuddiesPage.module.scss';

/**
 * `/buddies` (design/pages/binomes-notifications.md, captures 60 to 65): the connections with other
 * divers, the QR and the pseudo to make new ones.
 */
export function BuddiesPage() {
  const state = useBuddiesPage();
  return (
    <div className={styles.page}>
      <title>{pageTitle('Binômes')}</title>
      <header className={styles.header}>
        <Overline tone="accent" className={styles.overline}>
          Binômes · connexions E-Deep
        </Overline>
        <h1 className={styles.title}>Binômes</h1>
        <p className={styles.subtitle}>
          Connecte-toi aux plongeurs avec qui tu plonges pour leur proposer tes plongées. Une
          connexion ne donne accès à aucune de tes plongées.
        </p>
      </header>
      {state.status === 'loading' && <BuddiesSkeleton />}
      {state.status === 'error' && <BuddiesError onRetry={state.retry} />}
      {state.status === 'ready' && <BuddiesReady data={state} />}
    </div>
  );
}
