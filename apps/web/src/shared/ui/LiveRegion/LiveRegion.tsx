import type { ReactNode } from 'react';
import { cx } from '@/shared/lib/classNames';
import styles from './LiveRegion.module.scss';

export interface LiveRegionProps {
  /** What is announced when it changes (a search result, an outcome). */
  children?: ReactNode;
  /** Announced to screen readers only. Default: shown. */
  visuallyHidden?: boolean;
  className?: string | undefined;
}

/**
 * Polite status region, to be mounted once and kept: a region that appears with its content is not
 * always announced, one whose content changes is.
 */
export function LiveRegion({ children, visuallyHidden = false, className }: LiveRegionProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cx(visuallyHidden && styles.hidden, className)}
    >
      {children}
    </div>
  );
}
