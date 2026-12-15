import type { ShareSummary } from '@e-deep/shared';
import { formatFullName } from '@e-deep/client/format';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { ignoreDescription } from '../../lib/shareCard';

export interface IgnoreShareDialogProps {
  /** The proposal to ignore; `null`: closed. */
  share: ShareSummary | null;
  /** The refusal is being sent. */
  busy: boolean;
  onCancel: () => void;
  onConfirm: (share: ShareSummary) => void;
}

/** « Ignorer la proposition de Lucas Bernard ? » (connections.jsx · IgnoreDialog, capture 74). */
export function IgnoreShareDialog({ share, busy, onCancel, onConfirm }: IgnoreShareDialogProps) {
  return (
    <ConfirmDialog
      open={share !== null}
      title={
        share
          ? `Ignorer la proposition de ${formatFullName(share.sender.firstName, share.sender.lastName)} ?`
          : ''
      }
      description={share ? ignoreDescription(share) : undefined}
      cancelLabel="Annuler"
      confirmLabel="Ignorer"
      confirmVariant="secondary"
      confirmBusy={busy}
      onCancel={onCancel}
      onConfirm={() => share && onConfirm(share)}
    />
  );
}
