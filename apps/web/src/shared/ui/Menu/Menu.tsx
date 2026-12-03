import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { cx } from '@/shared/lib/classNames';
import { Icon, type IconName } from '@/shared/ui/Icon';
import styles from './Menu.module.scss';

export interface MenuAction {
  id: string;
  label: string;
  icon: IconName;
  onSelect: () => void;
  tone?: 'danger';
  /** Only in the phone menu (the page shows it as a button above). */
  phoneOnly?: boolean;
}

export interface MenuProps {
  actions: readonly MenuAction[];
  /** Accessible name of the « … » button (« Actions pour Lucas Bernard »). */
  triggerLabel: string;
  /** Accessible name of the menu (« Actions du site »). */
  menuLabel: string;
  /**
   * `framed`: a 40px framed button at every width (a row of a list). Default `adaptive`: bare in a
   * phone top bar, framed from the tablet.
   */
  trigger?: 'adaptive' | 'framed';
  className?: string | undefined;
}

/**
 * « … » menu button (sites.jsx · SiteDetailDesktop, connections.jsx · ConnectionRow). ↓ / Entrée
 * open it on the first item, ↑ ↓ move, Échap closes and gives the focus back, a click outside
 * closes.
 */
export function Menu({
  actions,
  triggerLabel,
  menuLabel,
  trigger = 'adaptive',
  className,
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // The items shown at this width (the phone-only ones are hidden by CSS above).
  const visibleItems = () =>
    Array.from(
      rootRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
    ).filter((item) => getComputedStyle(item).display !== 'none');

  const close = (giveFocusBack: boolean) => {
    setOpen(false);
    if (giveFocusBack) buttonRef.current?.focus();
  };

  // Opened: focus on the first item; a click or a focus outside closes it.
  useEffect(() => {
    if (!open) return;
    visibleItems()[0]?.focus();
    const onOutside = (event: Event) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('focusin', onOutside);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('focusin', onOutside);
    };
  }, [open]);

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const visible = visibleItems();
    const index = visible.findIndex((item) => item === document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      visible[(index + step + visible.length) % visible.length]?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className={cx(styles.root, className)}>
      <button
        ref={buttonRef}
        type="button"
        className={cx(styles.trigger, trigger === 'framed' && styles.framed)}
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <Icon name="more" size="lg" />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={menuLabel}
          className={styles.menu}
          onKeyDown={onMenuKeyDown}
        >
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={cx(
                styles.item,
                action.tone === 'danger' && styles.danger,
                action.phoneOnly && styles.phoneOnly,
              )}
              onClick={() => {
                close(true);
                action.onSelect();
              }}
            >
              <Icon name={action.icon} size="sm" />
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
