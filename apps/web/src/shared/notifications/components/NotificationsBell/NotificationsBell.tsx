import { IconLink, type IconButtonVariant } from '@/shared/ui/IconButton';
import type { IconSize } from '@/shared/ui/Icon';
import { useNotificationsCount } from '../../hooks/useNotificationsCount';
import { bellLabel } from '../../lib/bellLabel';

export interface NotificationsBellProps {
  /** ghost: phone top bar (default) · secondary: desktop header. */
  variant?: IconButtonVariant;
  iconSize?: IconSize;
  className?: string | undefined;
}

/**
 * The bell: a link to `/notifications` with the count of what waits there (proposals and
 * connection requests, D81), no badge at 0 nor while the count is unknown.
 */
export function NotificationsBell({
  variant = 'ghost',
  iconSize,
  className,
}: NotificationsBellProps) {
  const total = useNotificationsCount()?.total ?? 0;
  return (
    <IconLink
      to="/notifications"
      icon="bell"
      label={bellLabel(total)}
      count={total}
      variant={variant}
      className={className}
      {...(iconSize === undefined ? {} : { iconSize })}
    />
  );
}
