import { Button } from '@/shared/ui/Button';
import { LOAD_FAILED } from '../../lib/messages';
import styles from './SharesError.module.scss';

export interface SharesErrorProps {
  onRetry: () => void;
}

/** `/notifications` when the proposals could not be read: say so, offer a new try. */
export function SharesError({ onRetry }: SharesErrorProps) {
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
