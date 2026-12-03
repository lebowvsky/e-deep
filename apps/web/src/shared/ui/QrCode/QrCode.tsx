import { useMemo } from 'react';
import { cx } from '@/shared/lib/classNames';
import { qrMatrixOf, qrPath, qrViewSize } from './qrMatrix';
import styles from './QrCode.module.scss';

export interface QrCodeProps {
  /** The text encoded (an invitation URL). */
  value: string;
  /** Accessible name of the image (« QR code de ton invitation »). */
  label: string;
  /** md 196px (« Mon QR » card) · lg 290px (full screen). Default `md`. */
  size?: 'md' | 'lg';
  className?: string | undefined;
}

/**
 * QR code drawn as one SVG path (connections.jsx · QrCode): dark modules (`abyss`) on the
 * lightest colour of the theme (`textHigh`), the most contrast a camera can get, and the 4-module
 * quiet zone around them. `lean-qr` reaches only the signed-in app's lazy chunks.
 */
export function QrCode({ value, label, size = 'md', className }: QrCodeProps) {
  const { path, view } = useMemo(() => {
    const matrix = qrMatrixOf(value);
    return { path: qrPath(matrix), view: qrViewSize(matrix.size) };
  }, [value]);
  return (
    <svg
      className={cx(styles.qr, styles[size], className)}
      role="img"
      aria-label={label}
      viewBox={`0 0 ${view} ${view}`}
      shapeRendering="crispEdges"
      focusable="false"
    >
      <path className={styles.modules} d={path} />
    </svg>
  );
}
