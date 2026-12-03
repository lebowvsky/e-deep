import { Button } from '@/shared/ui/Button';
import { QrCode } from '@/shared/ui/QrCode';
import { Skeleton } from '@/shared/ui/Skeleton';
import type { Loadable } from '../../types';
import { InviteLinkBox } from '../InviteLinkBox';
import { SectionCard } from '../SectionCard';
import styles from './InviteQrCard.module.scss';

export const QR_LABEL = 'QR code de ton invitation';

export interface InviteQrCardProps {
  invite: Loadable<string>;
  /** « Régénérer » → the confirmation dialog (63). */
  onRotate: () => void;
  className?: string | undefined;
}

/** « Mon QR » (connections.jsx · QrCard): the QR, the instruction, the link, « Régénérer ». */
export function InviteQrCard({ invite, onRotate, className }: InviteQrCardProps) {
  return (
    <SectionCard titleId="buddies-qr-title" title="Mon QR" className={className}>
      <div className={styles.qr} aria-busy={invite.status === 'loading' || undefined}>
        {invite.status === 'ready' && <QrCode value={invite.value} label={QR_LABEL} />}
        {invite.status === 'loading' && <Skeleton shape="block" className={styles.skeleton} />}
        {invite.status === 'error' && (
          <div className={styles.error}>
            <p>Ton QR n’a pas pu être chargé.</p>
            <Button onClick={invite.retry}>Réessayer</Button>
          </div>
        )}
      </div>
      <p className={styles.text}>
        Fais scanner ce QR par ton binôme avec l’appareil photo de son téléphone. Vous serez
        connectés dès qu’il confirme.
      </p>
      {invite.status === 'ready' && <InviteLinkBox url={invite.value} />}
      <div className={styles.footer}>
        <span className={styles.footerText}>Lien diffusé trop largement ? Régénère-le.</span>
        <Button
          variant="ghost"
          icon="refresh"
          onClick={invite.status === 'ready' ? onRotate : undefined}
          aria-disabled={invite.status !== 'ready' || undefined}
        >
          Régénérer
        </Button>
      </div>
    </SectionCard>
  );
}
