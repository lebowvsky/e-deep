import { useId, useState, type ReactNode } from 'react';
import { cx } from '@/shared/lib/classNames';
import { Icon, type IconName } from '@/shared/ui/Icon';
import styles from './Disclosure.module.scss';

export interface DisclosureProps {
  /** Text of the button (« Plongeurs bloqués »). */
  summary: string;
  /** Mono count after the summary, read with it. */
  count?: number | undefined;
  icon?: IconName;
  /** Folded by default. */
  defaultOpen?: boolean;
  /** Content shown while open. */
  children: ReactNode;
  className?: string | undefined;
}

/**
 * A button that shows or hides the content under it (connections.jsx · BlockedDisclosure):
 * `aria-expanded` + `aria-controls`, the chevron turned while open.
 */
export function Disclosure({
  summary,
  count,
  icon,
  defaultOpen = false,
  children,
  className,
}: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  return (
    <section className={cx(styles.root, open && styles.open, className)}>
      <button
        type="button"
        className={styles.button}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
      >
        <span className={styles.summary}>
          {icon && <Icon name={icon} size="md" />}
          {summary}
          {count !== undefined && <span className={styles.count}>{count}</span>}
        </span>
        <Icon name="chevronDown" size="md" className={styles.chevron} />
      </button>
      <div id={panelId} className={styles.panel} hidden={!open}>
        {children}
      </div>
    </section>
  );
}
