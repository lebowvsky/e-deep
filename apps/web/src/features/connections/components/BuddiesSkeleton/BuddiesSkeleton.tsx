import { Skeleton } from '@/shared/ui/Skeleton';
import styles from './BuddiesSkeleton.module.scss';

const ROWS = [0, 1, 2];

/** `/buddies` while its lists load: the connections card, three rows. */
export function BuddiesSkeleton() {
  return (
    <>
      {/* Live region kept outside the aria-busy container, which can silence it. */}
      <p className={styles.srOnly} role="status">
        Chargement de tes binômes
      </p>
      <div className={styles.root} aria-busy="true">
        <div className={styles.card} aria-hidden="true">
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
    </>
  );
}
