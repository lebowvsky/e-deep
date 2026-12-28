import { Link } from 'react-router';
import { iconStroke } from '@e-deep/design-tokens';
import { BRAND_WORDMARK } from '@/shared/config/app';
import { cx } from '@/shared/lib/classNames';
import styles from './Brand.module.scss';

export type LogoMarkSize = 'sm' | 'md' | 'lg';

export interface LogoMarkProps {
  /** sm 24 (mobile top bar) · md 28 (sidebar, drawer) · lg 40 (auth screens) */
  size?: LogoMarkSize;
  className?: string | undefined;
}

/**
 * The logo symbol alone (an « e » ring whose bar is a wave), decorative: the word is said next to
 * it. The ring is drawn last, over the ends of the wave.
 */
export function LogoMark({ size = 'md', className }: LogoMarkProps) {
  return (
    <svg
      className={cx(styles.mark, styles[size], className)}
      viewBox="8 8 48 48"
      fill="none"
      strokeWidth={iconStroke.brand}
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <path className={styles.wave} d="M12 32C18.7 26.5 25.3 26.5 32 32S45.3 37.5 52 32" />
      <path className={styles.ring} d="M52 32A20 20 0 1 0 46.14 46.14" />
    </svg>
  );
}

export interface WordmarkProps {
  className?: string | undefined;
}

const WORDMARK_TEXT = `${BRAND_WORDMARK.strong}${BRAND_WORDMARK.soft}`;

/**
 * The word of the logo, « edeep » strong then « -diving » soft. Screen readers get it whole, in one
 * text node: the two coloured halves are hidden from them.
 *
 * Sets only the colours and weights: the parent sets the size and line height
 * (`@include type($type-brand…)`).
 */
export function Wordmark({ className }: WordmarkProps) {
  return (
    <span className={cx(styles.wordmark, className)}>
      <span className={styles.spoken}>{WORDMARK_TEXT}</span>
      <span aria-hidden="true">
        <span className={styles.strong}>{BRAND_WORDMARK.strong}</span>
        <span className={styles.soft}>{BRAND_WORDMARK.soft}</span>
      </span>
    </span>
  );
}

export interface BrandProps {
  /** md: sidebar / drawer · sm: mobile top bar */
  size?: 'sm' | 'md';
  /** Where the brand leads: the dashboard in the app, the landing page on the public pages. */
  to?: string;
  className?: string | undefined;
}

/** Logo symbol + word of the logo, as a link home. */
export function Brand({ size = 'md', to = '/dashboard', className }: BrandProps) {
  return (
    <Link
      to={to}
      className={cx(styles.brand, size === 'md' ? styles.brandMd : styles.brandSm, className)}
    >
      <LogoMark size={size} />
      <Wordmark className={styles.name} />
    </Link>
  );
}
