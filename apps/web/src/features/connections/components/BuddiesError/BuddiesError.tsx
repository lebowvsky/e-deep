import { Button } from '@/shared/ui/Button';
import { LOAD_FAILED } from '../../lib/messages';
import styles from './BuddiesError.module.scss';

export interface BuddiesErrorProps {
  onRetry: () => void;
}

/** `/buddies` when its lists could not be read: say so, offer a new try. */
export function BuddiesError({ onRetry }: BuddiesErrorProps) {
  return (
    <div className={styles.root} role="alert">
      <p className={styles.title}>{LOAD_FAILED}</p>
      <p className={styles.hint}>Vérifie ta connexion, puis réessaie.</p>
      <Button onClick={onRetry} icon="refresh">
        Réessayer
      </Button>
    </div>
  );
}
