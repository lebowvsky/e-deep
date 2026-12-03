import { Skeleton } from '@/shared/ui/Skeleton';
import styles from './BuddiesSkeleton.module.scss';

const ROWS = [0, 1, 2];

/** `/buddies` while its lists load: the connections card, three rows. */
export function BuddiesSkeleton() {
  return (
    <div className={styles.root} aria-busy="true" aria-label="Chargement de tes binômes">
      <div className={styles.card}>
        <Skeleton shape="block" className={styles.title} />
        {ROWS.map((row) => (
          <div key={row} className={styles.row}>
            <Skeleton shape="block" className={styles.avatar} />
            <div className={styles.lines}>
              <Skeleton className={styles.line} />
              <Skeleton className={styles.lineShort} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
