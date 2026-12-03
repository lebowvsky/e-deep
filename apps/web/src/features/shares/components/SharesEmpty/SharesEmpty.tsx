import { ButtonLink } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import styles from './SharesEmpty.module.scss';

/** No proposal waiting (connections.jsx · NotificationsEmptyMobile, capture 73). */
export function SharesEmpty() {
  return (
    <div className={styles.root}>
      <span className={styles.icon} aria-hidden="true">
        <Icon name="inbox" size="xxl" />
      </span>
      <h2 className={styles.title}>Aucune proposition en attente</h2>
      <p className={styles.text}>
        Quand un binôme connecté t’ajoute à sa palanquée, sa plongée apparaît ici, prête à rejoindre
        ton carnet.
      </p>
      <ButtonLink to="/buddies" icon="users" className={styles.action}>
        Gérer mes binômes
      </ButtonLink>
    </div>
  );
}
