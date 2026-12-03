import { useRef } from 'react';
import type { BuddiesActions } from '../../hooks/useBuddiesActions';
import { diverName } from '../../lib/contacts';
import type { BuddiesData } from '../../types';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { Sheet } from '@/shared/ui/Sheet';
import type { CurrentDiver } from '@/shared/session/types';
import { HandleSearch } from '../HandleSearch';
import { LinkContactSheet } from '../LinkContactSheet';
import { QrFullscreenDialog } from '../QrFullscreenDialog';
import styles from './BuddiesDialogs.module.scss';

export interface BuddiesDialogsProps {
  data: BuddiesData;
  actions: BuddiesActions;
  me: CurrentDiver;
}

/**
 * The dialogs of `/buddies`: the QR full screen and the search (phones), the link of a contact
 * (65), the confirmations of a new QR (63), of a removal and of a block (64).
 */
export function BuddiesDialogs({ data, actions, me }: BuddiesDialogsProps) {
  const { dialog, close, pending } = actions;
  const searchFieldRef = useRef<HTMLInputElement>(null);
  const removing = dialog?.kind === 'remove' ? dialog.connection : null;
  const blocking = dialog?.kind === 'block' ? dialog.connection : null;
  const linking = dialog?.kind === 'link' ? dialog.connection : null;
  return (
    <>
      {data.invite.status === 'ready' && (
        <QrFullscreenDialog
          open={dialog?.kind === 'qr'}
          onClose={close}
          url={data.invite.value}
          me={me}
          handle={data.profile.handle}
        />
      )}
      <Sheet
        open={dialog?.kind === 'search'}
        onClose={close}
        title="Ajouter par pseudo"
        height="content"
        initialFocusRef={searchFieldRef}
      >
        <div className={styles.searchSheet}>
          <HandleSearch inputRef={searchFieldRef} />
        </div>
      </Sheet>
      {linking && (
        <LinkContactSheet
          key={linking.diver.id}
          connection={linking}
          buddies={data.buddies}
          contactsState={data.contactsState}
          accepted={data.connections.accepted}
          onClose={close}
          onLinked={() => actions.linked(linking)}
        />
      )}
      <ConfirmDialog
        open={dialog?.kind === 'rotate'}
        title="Régénérer ton QR ?"
        description={
          <>
            L’ancien QR et l’ancien lien{' '}
            <strong className={styles.strong}>cesseront immédiatement de fonctionner</strong>, y
            compris s’ils ont été partagés. Tes connexions actuelles ne changent pas.
          </>
        }
        cancelLabel="Annuler"
        confirmLabel="Régénérer"
        confirmBusy={pending.rotate}
        onCancel={close}
        onConfirm={actions.rotate}
      />
      <ConfirmDialog
        open={removing !== null}
        title={removing ? `Retirer ${diverName(removing.diver)} de tes connexions ?` : ''}
        description="Vos contacts seront dissociés et les propositions en attente supprimées."
        cancelLabel="Annuler"
        confirmLabel="Retirer"
        confirmVariant="danger"
        confirmBusy={pending.remove}
        onCancel={close}
        onConfirm={() => removing && actions.removeConnection(removing)}
      />
      <ConfirmDialog
        open={blocking !== null}
        title={blocking ? `Bloquer ${diverName(blocking.diver)} ?` : ''}
        cancelLabel="Annuler"
        confirmLabel="Bloquer"
        confirmVariant="danger"
        confirmBusy={pending.block}
        onCancel={close}
        onConfirm={() => blocking && actions.blockConnection(blocking)}
      >
        <ul className={styles.blockList}>
          <li>Votre connexion est supprimée et vos contacts sont dissociés.</li>
          <li>Ni demande, ni QR, ni proposition de plongée ne passera entre vous.</li>
          <li>Cette personne n’en est pas informée. Tu peux la débloquer plus tard.</li>
        </ul>
      </ConfirmDialog>
    </>
  );
}
