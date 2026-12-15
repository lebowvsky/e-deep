import type { BuddyListItem } from '@e-deep/shared';
import { useNavigate, useParams } from 'react-router';
import { InviteCard } from '@/features/connections/components/InviteCard';
import {
  useCreateLinkedContact,
  useLinkContact,
} from '@/features/connections/hooks/useConnectionActions';
import { useInvite } from '@/features/connections/hooks/useInvite';
import { ACTION_FAILED } from '@/features/connections/lib/messages';
import { pageTitle } from '@/shared/config/app';
import { formatFullName } from '@e-deep/client/format';
import { useCurrentDiver } from '@/shared/session/hooks/useCurrentDiver';
import { useEndSession } from '@/shared/session/hooks/useEndSession';
import { loginPath } from '@/shared/session/lib/sessionPaths';
import { useToast } from '@/shared/ui/Toast';

/**
 * `/invite/:token` (D77, D78, captures 66 to 70): the diver who scanned a QR confirms the
 * connection, then links its new connection to a contact of the dive team.
 */
export function InvitePage() {
  const { token = '' } = useParams();
  const invite = useInvite(token);
  const me = useCurrentDiver();
  const endSession = useEndSession();
  const navigate = useNavigate();
  const { notify } = useToast();
  const link = useLinkContact();
  const create = useCreateLinkedContact();
  const diverId = invite.state.status === 'connected' ? invite.state.diver.id : null;

  const linked = () => {
    notify('Contact associé');
    void navigate('/buddies');
  };

  const changeAccount = async () => {
    try {
      await endSession({ kind: 'logout' });
      await navigate(loginPath(`/invite/${token}`), { replace: true });
    } catch {
      notify('La déconnexion n’a pas abouti. Réessaie.');
    }
  };

  return (
    <>
      <title>{pageTitle('Invitation')}</title>
      <InviteCard
        state={invite.state}
        onConfirm={invite.confirm}
        confirming={invite.confirming}
        confirmFailed={invite.confirmFailed}
        sessionName={formatFullName(me.firstName, me.lastName)}
        onChangeAccount={() => void changeAccount()}
        onLink={(buddy: BuddyListItem) => {
          if (diverId !== null) link.mutate({ buddyId: buddy.id, diverId }, { onSuccess: linked });
        }}
        onCreate={(lastName) => {
          if (diverId === null || invite.state.status !== 'connected') return;
          const { firstName } = invite.state.diver;
          create.mutate({ diverId, firstName, lastName }, { onSuccess: linked });
        }}
        linking={link.isPending || create.isPending}
        linkError={link.isError || create.isError ? ACTION_FAILED : null}
      />
    </>
  );
}
