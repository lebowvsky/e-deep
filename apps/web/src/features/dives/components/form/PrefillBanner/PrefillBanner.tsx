import { useId, type Ref } from 'react';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import styles from './PrefillBanner.module.scss';

export type PrefillBannerProps =
  | {
      /**
       * suggestion: a new dive, the latest one is less than 48 h old (« Reprendre ») · duplicate:
       * the form was filled from that dive (« Repartir de zéro »).
       */
      variant: 'suggestion' | 'duplicate';
      /** Logbook number of the source dive. */
      number: number;
      /** Site of the source dive, named by the duplicate banner. */
      siteName: string;
      onAction: () => void;
    }
  /**
   * A dive proposed by a connection (not in the mockups: the look of the duplicate banner). A
   * region named by its text, focusable from code: the form opens on it.
   */
  | {
      variant: 'share';
      senderName: string;
      /** « Saisir mes mesures »: to the first measure. */
      onAction: () => void;
    };

/** The share banner's element (the form focuses it); the other variants ignore it. */
type PrefillBannerRef = { ref?: Ref<HTMLElement> };

/** What the form takes from another dive (dive-form.jsx · bandeau préremplissage). */
export function PrefillBanner({ ref, ...props }: PrefillBannerProps & PrefillBannerRef) {
  const textId = useId();
  switch (props.variant) {
    case 'share':
      return (
        <section
          ref={ref}
          className={styles.banner}
          data-variant={props.variant}
          aria-labelledby={textId}
          tabIndex={-1}
        >
          <Icon name="users" size="md" className={styles.icon} />
          <p id={textId} className={styles.text}>
            Proposée par {props.senderName}. Vérifie la date et le site, puis saisis tes mesures.
          </p>
          <button type="button" className={styles.textButton} onClick={props.onAction}>
            Saisir mes mesures
          </button>
        </section>
      );
    case 'suggestion':
      return (
        <div className={styles.banner} data-variant={props.variant}>
          <Icon name="copy" size="md" className={styles.icon} />
          <p className={styles.text}>
            Reprendre la palanquée, l’équipement et les conditions de{' '}
            <span className={styles.number}>#{props.number}</span> ?
          </p>
          <Button className={styles.action} onClick={props.onAction}>
            Reprendre
          </Button>
        </div>
      );
    case 'duplicate':
      return (
        <div className={styles.banner} data-variant={props.variant}>
          <Icon name="copy" size="md" className={styles.icon} />
          <p className={styles.text}>
            Prérempli depuis <span className={styles.number}>#{props.number}</span> ·{' '}
            {props.siteName}
            <span className={styles.secondary}> — palanquée, équipement et conditions repris.</span>
          </p>
          <button type="button" className={styles.textButton} onClick={props.onAction}>
            Repartir de zéro
          </button>
        </div>
      );
  }
}
