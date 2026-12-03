import { useCurrentDiver } from '@/shared/session/hooks/useCurrentDiver';
import { Button } from '@/shared/ui/Button';
import { Overline } from '@/shared/ui/Overline';
import { useBuddiesActions } from '../../hooks/useBuddiesActions';
import type { BuddiesData } from '../../types';
import { BlockedList } from '../BlockedList';
import { BuddiesDialogs } from '../BuddiesDialogs';
import { ConnectionList } from '../ConnectionList';
import { HandleSearch } from '../HandleSearch';
import { HandleSettings } from '../HandleSettings';
import { InviteQrCard } from '../InviteQrCard';
import { ReceivedRequests } from '../ReceivedRequests';
import { SectionCard } from '../SectionCard';
import { SentRequests } from '../SentRequests';
import styles from './BuddiesReady.module.scss';

export interface BuddiesReadyProps {
  data: BuddiesData;
}

/**
 * `/buddies` once read (connections.jsx · BuddiesDesktop, BuddiesMobile): the lists in the order of
 * the actions they wait for, « Ajouter un binôme » beside them on desktop. Phones: « Montrer mon
 * QR » and « Par pseudo » open the QR full screen and the search in a sheet.
 */
export function BuddiesReady({ data }: BuddiesReadyProps) {
  const { connections, blocked, buddies, invite, profile } = data;
  const me = useCurrentDiver();
  const actions = useBuddiesActions(data);
  const { open, busy } = actions;

  return (
    <>
      <div className={styles.quickActions}>
        <Button
          variant="primary"
          size="lg"
          icon="qr"
          aria-disabled={invite.status !== 'ready' || undefined}
          onClick={invite.status === 'ready' ? () => open({ kind: 'qr' }) : undefined}
        >
          Montrer mon QR
        </Button>
        <Button size="lg" icon="at" onClick={() => open({ kind: 'search' })}>
          Par pseudo
        </Button>
      </div>
      <div className={styles.grid}>
        <div className={styles.column}>
          <div className={styles.received}>
            <ReceivedRequests
              requests={connections.received}
              busyId={busy.received}
              onAccept={actions.accept}
              onRefuse={actions.refuse}
            />
          </div>
          <div className={styles.connections}>
            <ConnectionList
              connections={connections.accepted}
              buddies={buddies}
              onLink={(connection) => open({ kind: 'link', connection })}
              onUnlink={actions.unlink}
              onRemove={(connection) => open({ kind: 'remove', connection })}
              onBlock={(connection) => open({ kind: 'block', connection })}
            />
          </div>
          <div className={styles.sent}>
            <SentRequests
              requests={connections.sent}
              busyId={busy.sent}
              onCancel={actions.cancel}
            />
          </div>
          <div className={styles.blocked}>
            <BlockedList blocked={blocked} busyId={busy.blocked} onUnblock={actions.unblock} />
          </div>
        </div>
        <div className={styles.column}>
          <Overline as="h2" className={styles.addTitle}>
            Ajouter un binôme
          </Overline>
          <InviteQrCard
            className={styles.qr}
            invite={invite}
            onRotate={() => open({ kind: 'rotate' })}
          />
          <SectionCard
            titleId="buddies-search-title"
            title="Ajouter par pseudo"
            className={styles.search}
          >
            <HandleSearch />
          </SectionCard>
          <HandleSettings
            // Saved from another tab or device: the field starts again from the stored pseudo.
            key={profile.handle ?? ''}
            profile={profile}
            className={styles.handle}
          />
        </div>
      </div>
      <BuddiesDialogs data={data} actions={actions} me={me} />
    </>
  );
}
