import { ButtonLink } from '@/shared/ui/Button';
import { Card } from '@/shared/ui/Card';
import { Overline } from '@/shared/ui/Overline';
import styles from './ShareUnavailable.module.scss';

/**
 * `/dives/new?share=` of a proposal already answered, unknown or whose dive is gone (one neutral
 * `404`): say so, lead back to the notifications. It is the page h1.
 */
export function ShareUnavailable() {
  return (
    <Card as="section" padding="lg" className={styles.card}>
      <Overline>Proposition</Overline>
      <h1 className={styles.message}>Cette proposition n’est plus disponible</h1>
      <ButtonLink to="/notifications" icon="chevronLeft" className={styles.back}>
        Retour aux notifications
      </ButtonLink>
    </Card>
  );
}
