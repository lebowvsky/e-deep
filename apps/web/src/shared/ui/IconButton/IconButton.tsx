import type { ComponentProps } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cx } from '@/shared/lib/classNames';
import { formatBadgeCount } from '@e-deep/client/format';
import { Icon, type IconName, type IconSize } from '@/shared/ui/Icon';
import styles from './IconButton.module.scss';

export type IconButtonVariant = 'secondary' | 'ghost';

interface IconButtonOwnProps {
  icon: IconName;
  /** Accessible name — required: the button has no visible text. */
  label: string;
  /** secondary: 40px framed (desktop header) · ghost: 44px bare (mobile top bar, drawer). */
  variant?: IconButtonVariant;
  iconSize?: IconSize;
  /** Numeric accent badge (what waits behind the bell), hidden at 0. Announce it in `label`. */
  count?: number;
  className?: string | undefined;
}

export type IconButtonProps = IconButtonOwnProps &
  Omit<ComponentProps<'button'>, keyof IconButtonOwnProps | 'children' | 'aria-label'>;

export type IconLinkProps = IconButtonOwnProps &
  Omit<LinkProps, keyof IconButtonOwnProps | 'children' | 'aria-label'>;

interface ContentProps {
  icon: IconName;
  iconSize: IconSize;
  count: number;
}

function Content({ icon, iconSize, count }: ContentProps) {
  return (
    <>
      <Icon name={icon} size={iconSize} />
      {count > 0 && (
        <span className={styles.count} aria-hidden="true">
          {formatBadgeCount(count)}
        </span>
      )}
    </>
  );
}

/** Icon-only `<button>` with a required accessible name. */
export function IconButton({
  icon,
  label,
  variant = 'ghost',
  iconSize = 'lg',
  count = 0,
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cx(styles.iconButton, styles[variant], className)}
      {...rest}
    >
      <Content icon={icon} iconSize={iconSize} count={count} />
    </button>
  );
}

/** Icon-only router link with a required accessible name. */
export function IconLink({
  icon,
  label,
  variant = 'ghost',
  iconSize = 'lg',
  count = 0,
  className,
  ...rest
}: IconLinkProps) {
  return (
    <Link
      aria-label={label}
      className={cx(styles.iconButton, styles[variant], className)}
      {...rest}
    >
      <Content icon={icon} iconSize={iconSize} count={count} />
    </Link>
  );
}
