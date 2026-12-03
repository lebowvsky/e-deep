import { Skeleton } from '@/shared/ui/Skeleton';
import styles from './SharesSkeleton.module.scss';

const CARDS = [0, 1];

/** `/notifications` while the proposals load: two cards. */
export function SharesSkeleton() {
  return (
    <div className={styles.root} aria-busy="true" aria-label="Chargement de tes notifications">
      {CARDS.map((card) => (
        <div key={card} className={styles.card}>
          <div className={styles.head}>
            <Skeleton shape="block" className={styles.avatar} />
            <div className={styles.lines}>
              <Skeleton className={styles.line} />
              <Skeleton className={styles.lineShort} />
            </div>
          </div>
          <Skeleton shape="block" className={styles.details} />
          <div className={styles.actions}>
            <Skeleton shape="control" className={styles.button} />
          </div>
        </div>
      ))}
    </div>
  );
}
