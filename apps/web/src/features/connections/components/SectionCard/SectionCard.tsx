import type { ReactNode } from 'react';
import { cx } from '@/shared/lib/classNames';
import styles from './SectionCard.module.scss';

export interface SectionCardProps {
  /** Id of the title: the card is labelled by it, and it takes the focus when the card empties. */
  titleId: string;
  title: string;
  /** Mono count after the title (« Demandes reçues 1 »). */
  count?: number | undefined;
  /** `accent`: the card that waits for an answer (« Demandes reçues »). */
  tone?: 'default' | 'accent';
  children: ReactNode;
  className?: string | undefined;
}

/** A card of `/buddies` (connections.jsx · Card + CardHead): its title, its count, its content. */
export function SectionCard({
  titleId,
  title,
  count,
  tone = 'default',
  children,
  className,
}: SectionCardProps) {
  return (
    <section
      className={cx(styles.card, tone === 'accent' && styles.accent, className)}
      aria-labelledby={titleId}
    >
      <h2 id={titleId} className={styles.title} tabIndex={-1}>
        {title}
        {count !== undefined && <span className={styles.count}>{count}</span>}
      </h2>
      {children}
    </section>
  );
}
