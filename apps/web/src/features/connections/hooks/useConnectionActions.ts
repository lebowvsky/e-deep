// The writes of the connections, and what each one makes stale (docs/plans/buddy-connections.md):
//   - a request answered (accepted, refused, cancelled), a removal, a block → the lists and the
//     bell's count (D81);
//   - a link, an unlink, a contact created, a removal, a block → the contacts and the dive log
//     (the dive team of the form, its « E-Deep » badges).
import type {
  ConnectionsResponse,
  ConnectionView,
  HandleResponse,
  LinkedContactRequest,
  MeResponse,
} from '@e-deep/shared';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { BUDDIES_QUERY_KEY } from '@/shared/buddies/api/buddiesApi';
import { DIVE_LOG_QUERY_KEY } from '@/shared/diveLog/diveLogApi';
import { useApiClient } from '@/shared/hooks/useApiClient';
import { NOTIFICATIONS_COUNT_QUERY_KEY } from '@/shared/notifications/queryKeys';
import { sessionKeys } from '@/shared/session/api/meApi';
import {
  acceptConnection,
  blockDiver,
  createLinkedContact,
  deleteConnection,
  linkContact,
  requestConnection,
  rotateInviteCode,
  unblockDiver,
  updateHandle,
} from '../api/connectionsApi';
import { connectionsKeys } from '../api/queryKeys';

type Key = readonly unknown[];

const LISTS: readonly Key[] = [connectionsKeys.list(), NOTIFICATIONS_COUNT_QUERY_KEY];
const CONTACTS: readonly Key[] = [BUDDIES_QUERY_KEY, DIVE_LOG_QUERY_KEY];

function invalidate(queryClient: QueryClient, keys: readonly Key[]): Promise<void> {
  return Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey }))).then(
    () => undefined,
  );
}

/** The lists without `diverId`, at once: the row leaves before the refetch, the focus can move. */
function dropDiver(queryClient: QueryClient, diverId: string) {
  queryClient.setQueryData<ConnectionsResponse>(connectionsKeys.list(), (lists) => {
    if (!lists) return lists;
    const keep = (items: ConnectionView[]) => items.filter(({ diver }) => diver.id !== diverId);
    return {
      accepted: keep(lists.accepted),
      received: keep(lists.received),
      sent: keep(lists.sent),
    };
  });
}

/** « Envoyer une demande » (search by pseudo). */
export function useRequestConnection() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (diverId: string) => requestConnection(client, diverId),
    onSuccess: () => invalidate(queryClient, [connectionsKeys.list()]),
  });
}

/** « Accepter » a request received. */
export function useAcceptRequest() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (diverId: string) => acceptConnection(client, diverId),
    onSuccess: () => invalidate(queryClient, LISTS),
  });
}

/** « Refuser », « Annuler » a request sent, « Retirer la connexion » (one `DELETE`). */
export function useRemoveConnection() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (diverId: string) => deleteConnection(client, diverId),
    onSuccess: (_, diverId) => {
      dropDiver(queryClient, diverId);
      return invalidate(queryClient, [...LISTS, ...CONTACTS]);
    },
  });
}

/** « Bloquer »: the connection removed, the contacts unlinked. */
export function useBlockDiver() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (diverId: string) => blockDiver(client, diverId),
    onSuccess: (_, diverId) => {
      dropDiver(queryClient, diverId);
      return invalidate(queryClient, [...LISTS, connectionsKeys.blocks(), ...CONTACTS]);
    },
  });
}

/** « Débloquer ». */
export function useUnblockDiver() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (diverId: string) => unblockDiver(client, diverId),
    onSuccess: () => invalidate(queryClient, [connectionsKeys.blocks()]),
  });
}

export interface LinkContactVariables {
  buddyId: string;
  /** `null` unlinks the contact (« Dissocier »). */
  diverId: string | null;
  /**
   * The contact linked to `diverId` until now (« Associer à un autre contact »): one contact per
   * connected diver (RG-45), so it is unlinked first. Linked again if the new link fails.
   */
  previousBuddyId?: string | null;
}

/** « Associer à ce contact », « Associer à un autre contact », « Dissocier ». */
export function useLinkContact() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ buddyId, diverId, previousBuddyId }: LinkContactVariables) => {
      const previous =
        diverId !== null && previousBuddyId && previousBuddyId !== buddyId ? previousBuddyId : null;
      if (previous === null) return linkContact(client, buddyId, diverId);
      await linkContact(client, previous, null);
      try {
        return await linkContact(client, buddyId, diverId);
      } catch (error) {
        // Best effort: give the connection its contact back, then report the failure.
        await linkContact(client, previous, diverId).catch(() => undefined);
        throw error;
      }
    },
    onSuccess: () => invalidate(queryClient, [connectionsKeys.list(), ...CONTACTS]),
  });
}

export interface CreateContactVariables extends LinkedContactRequest {
  diverId: string;
}

/** « Créer un contact « Prénom Nom » », linked to the connection. */
export function useCreateLinkedContact() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ diverId, firstName, lastName }: CreateContactVariables) =>
      createLinkedContact(client, diverId, { firstName, lastName }),
    onSuccess: () => invalidate(queryClient, [connectionsKeys.list(), ...CONTACTS]),
  });
}

/** « Régénérer »: the new link replaces the old one in the cache. */
export function useRotateInviteCode() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => rotateInviteCode(client),
    onSuccess: (code) => queryClient.setQueryData(connectionsKeys.inviteCode(), code),
  });
}

/** « Enregistrer » the pseudo, « Me rendre trouvable »: the stored values go into `/me`. */
export function useSaveHandle() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: HandleResponse) => updateHandle(client, request),
    onSuccess: ({ handle, discoverable }) =>
      queryClient.setQueryData<MeResponse>(sessionKeys.me(), (me) =>
        me ? { ...me, diver: { ...me.diver, handle, discoverable } } : me,
      ),
  });
}
