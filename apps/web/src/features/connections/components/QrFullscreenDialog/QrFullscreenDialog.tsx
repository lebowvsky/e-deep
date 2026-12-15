import { useEffect, useEffectEvent, useId, useRef } from 'react';
import { useBodyScrollLock } from '@/shared/hooks/useBodyScrollLock';
import { useFocusTrap } from '@/shared/hooks/useFocusTrap';
import { useWakeLock } from '@/shared/hooks/useWakeLock';
import { formatFullName, formatInitials } from '@e-deep/client/format';
import { Avatar } from '@/shared/ui/Avatar';
import { IconButton } from '@/shared/ui/IconButton';
import { QrCode } from '@/shared/ui/QrCode';
import { InviteLinkBox } from '../InviteLinkBox';
import { QR_LABEL } from '../InviteQrCard';
import styles from './QrFullscreenDialog.module.scss';

export interface QrFullscreenDialogProps {
  open: boolean;
  onClose: () => void;
  /** The invitation link the QR encodes. */
  url: string;
  me: { firstName: string; lastName: string | null; avatarUrl?: string | undefined };
  handle: string | null;
}

/**
 * « Montrer mon QR » (connections.jsx · QrFullscreenMobile): a modal over the whole screen, the QR
 * as large as the phone allows, the link under it. Closes on ✕ and Échap; keeps the screen on
 * while open when the browser can (Wake Lock).
 */
export function QrFullscreenDialog({ open, onClose, url, me, handle }: QrFullscreenDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(panelRef, open);
  useBodyScrollLock(open);
  useWakeLock(open);

  const closeOnEscape = useEffectEvent(onClose);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeOnEscape();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      className={styles.dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className={styles.top}>
        <IconButton icon="close" iconSize="xl" label="Fermer" onClick={onClose} />
      </div>
      <div className={styles.body}>
        <Avatar
          initials={formatInitials(me.firstName, me.lastName)}
          src={me.avatarUrl}
          tone="neutral"
          size="xl"
        />
        <h2 id={titleId} className={styles.name}>
          {formatFullName(me.firstName, me.lastName)}
        </h2>
        {handle && <p className={styles.handle}>@{handle}</p>}
        <QrCode value={url} label={QR_LABEL} size="lg" className={styles.qr} />
        <p className={styles.text}>
          Ton binôme scanne avec l’appareil photo de son téléphone, puis confirme la connexion.
        </p>
      </div>
      <InviteLinkBox url={url} className={styles.link} />
    </div>
  );
}
