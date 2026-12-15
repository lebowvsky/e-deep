import type { DiverCard } from '@e-deep/shared';
import type { ReactNode } from 'react';
import { avatarColorOf } from '@/shared/lib/avatarColor';
import { cx } from '@/shared/lib/classNames';
import { formatInitials } from '@e-deep/client/format';
import { Avatar } from '@/shared/ui/Avatar';
import { diverName } from '../../lib/contacts';
import styles from './DiverRow.module.scss';

export interface DiverRowProps {
  /** Id of the row: it takes the focus when the row before it leaves the list. */
  id: string;
  diver: DiverCard;
  /** Line under the name (« Via ton pseudo · il y a 2 jours »). */
  meta: ReactNode;
  /** Next to the name (badge « E-Deep »). */
  badge?: ReactNode;
  /** The contact zone of a connection: under the name on phones, its own column on desktop. */
  contact?: ReactNode;
  /** Buttons on the right; `stack`: under the row, full width, on phones. */
  actions?: ReactNode;
  actionsLayout?: 'inline' | 'stack';
  /** The « … » menu, last. */
  menu?: ReactNode;
}

/**
 * A diver in a list of `/buddies` (connections.jsx · RequestRow, ConnectionRow): avatar, name,
 * meta, and the slots the list fills. Focusable by script only (`tabIndex={-1}`).
 */
export function DiverRow({
  id,
  diver,
  meta,
  badge,
  contact,
  actions,
  actionsLayout = 'inline',
  menu,
}: DiverRowProps) {
  return (
    <li
      id={id}
      tabIndex={-1}
      className={cx(styles.row, contact !== undefined && styles.withContact)}
    >
      <Avatar
        className={styles.avatar}
        initials={formatInitials(diver.firstName, diver.lastName)}
        src={diver.avatarUrl ?? undefined}
        color={avatarColorOf(diver.id)}
        size="lg"
      />
      <div className={styles.main}>
        <p className={styles.name}>
          <span>{diverName(diver)}</span>
          {badge}
        </p>
        <p className={styles.meta}>{meta}</p>
      </div>
      {contact !== undefined && <div className={styles.contact}>{contact}</div>}
      {actions && (
        <div className={cx(styles.actions, actionsLayout === 'stack' && styles.stack)}>
          {actions}
        </div>
      )}
      {menu && <div className={styles.menu}>{menu}</div>}
    </li>
  );
}
