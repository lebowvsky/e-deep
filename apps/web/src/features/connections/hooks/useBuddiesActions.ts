import type { BlockedDiver, ConnectionView } from '@e-deep/shared';
import { useEffect, useState } from 'react';
import { useToast } from '@/shared/ui/Toast';
import { CONNECTIONS_TITLE_ID } from '../lib/focusTargets';
import { nextFocusId } from '../lib/contacts';
import { ACTION_FAILED } from '../lib/messages';
import { rowId } from '../lib/rowIds';
import type { BuddiesData } from '../types';
import {
  useAcceptRequest,
  useBlockDiver,
  useLinkContact,
  useRemoveConnection,
  useRotateInviteCode,
  useUnblockDiver,
} from './useConnectionActions';

/** The dialog open over `/buddies`, if any (one at a time). */
export type BuddiesDialog =
  | { kind: 'remove' | 'block' | 'link'; connection: ConnectionView }
  | { kind: 'rotate' }
  | { kind: 'qr' }
  | { kind: 'search' };

type Listed = readonly { diver: { id: string } }[];

/** The row after `diverId` in `list`, or else the title of « Mes connexions » (always shown). */
function focusAfter(list: Listed, diverId: string): string {
  const next = nextFocusId(
    list.map(({ diver }) => diver.id),
    diverId,
  );
  return next === null ? CONNECTIONS_TITLE_ID : rowId(next);
}

/** The diver a mutation of one diver runs for, `null` when idle. */
const busyIdOf = (mutation: { isPending: boolean; variables: unknown }) =>
  mutation.isPending && typeof mutation.variables === 'string' ? mutation.variables : null;

/**
 * The actions of `/buddies` and their outcome: the dialog open, a toast, and the focus moved once a
 * row leaves (the next row, or the title of « Mes connexions »), after the dialog has given it back.
 */
export function useBuddiesActions({ connections, blocked }: BuddiesData) {
  const { notify } = useToast();
  const [dialog, setDialog] = useState<BuddiesDialog | null>(null);
  const [focusTarget, setFocusTarget] = useState<{ id: string } | null>(null);
  const accept = useAcceptRequest();
  const remove = useRemoveConnection();
  const block = useBlockDiver();
  const unblock = useUnblockDiver();
  const unlink = useLinkContact();
  const rotate = useRotateInviteCode();

  // A dialog's cleanup gives the focus back to its opener first; this runs after it.
  useEffect(() => {
    if (focusTarget) document.getElementById(focusTarget.id)?.focus();
  }, [focusTarget]);

  const failed = () => notify(ACTION_FAILED);
  const done = (message: string, focusId: string) => {
    setDialog(null);
    setFocusTarget({ id: focusId });
    notify(message);
  };
  const removeFrom = (list: Listed, diverId: string, message: string) =>
    remove.mutate(diverId, {
      onSuccess: () => done(message, focusAfter(list, diverId)),
      onError: failed,
    });

  return {
    dialog,
    open: setDialog,
    close: () => setDialog(null),
    busy: {
      received: busyIdOf(accept) ?? busyIdOf(remove),
      sent: busyIdOf(remove),
      blocked: busyIdOf(unblock),
    },
    pending: { remove: remove.isPending, block: block.isPending, rotate: rotate.isPending },
    accept: ({ diver }: ConnectionView) =>
      accept.mutate(diver.id, {
        // The diver is now in « Mes connexions », under the same row id.
        onSuccess: () => done('Demande acceptée', rowId(diver.id)),
        onError: failed,
      }),
    refuse: ({ diver }: ConnectionView) =>
      removeFrom(connections.received, diver.id, 'Demande refusée'),
    cancel: ({ diver }: ConnectionView) =>
      removeFrom(connections.sent, diver.id, 'Demande annulée'),
    removeConnection: ({ diver }: ConnectionView) =>
      removeFrom(connections.accepted, diver.id, 'Connexion retirée'),
    blockConnection: ({ diver }: ConnectionView) =>
      block.mutate(diver.id, {
        onSuccess: () => done('Blocage effectué', focusAfter(connections.accepted, diver.id)),
        onError: failed,
      }),
    unblock: ({ diver }: BlockedDiver) =>
      unblock.mutate(diver.id, {
        onSuccess: () => done('Blocage levé', focusAfter(blocked, diver.id)),
        onError: failed,
      }),
    unlink: ({ linkedBuddyId }: ConnectionView) => {
      if (linkedBuddyId === null) return;
      unlink.mutate(
        { buddyId: linkedBuddyId, diverId: null },
        { onSuccess: () => notify('Contact dissocié'), onError: failed },
      );
    },
    linked: ({ diver }: ConnectionView) => done('Contact associé', rowId(diver.id)),
    rotate: () =>
      rotate.mutate(undefined, {
        onSuccess: () => {
          setDialog(null);
          notify('Nouveau QR créé : l’ancien ne fonctionne plus');
        },
        onError: failed,
      }),
  };
}

export type BuddiesActions = ReturnType<typeof useBuddiesActions>;
