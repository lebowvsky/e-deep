import { useQuery } from '@tanstack/react-query';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { LOCAL_DATA } from '@/shared/lib/query/queryClient';

import { toLoggedDive, toSelfMember, type LogbookDive } from '../toLoggedDive';

/** The local changes still to send; read again like the log. */
export function useLocalChanges({ me, logbook }: Pick<SignedInSession, 'me' | 'logbook'>) {
  return useQuery({
    queryKey: [LOCAL_DATA, 'changes', me.diver.id],
    queryFn: () => logbook.countChanges(),
  });
}

/** The changes whose dive is not in the log; read again like it. */
export function useUnlistedChanges({ me, logbook }: Pick<SignedInSession, 'me' | 'logbook'>) {
  return useQuery({
    queryKey: [LOCAL_DATA, 'unlisted-changes', me.diver.id],
    queryFn: () => logbook.readUnlistedChanges(),
  });
}

/** Every dive of the local base, the latest first. */
export async function readLog({
  me,
  logbook,
}: Pick<SignedInSession, 'me' | 'logbook'>): Promise<LogbookDive[]> {
  const self = toSelfMember(me.diver);
  return (await logbook.read()).map((dive) => toLoggedDive(dive, self));
}

/** `readLog`, read again after each sync cycle. */
export function useLogbook({ me, logbook }: Pick<SignedInSession, 'me' | 'logbook'>) {
  return useQuery({
    queryKey: [LOCAL_DATA, 'logbook', me.diver.id],
    queryFn: () => readLog({ me, logbook }),
  });
}

/** Every site of the local base, dived or not; read again like the log. */
export function useLocalSites({ me, logbook }: Pick<SignedInSession, 'me' | 'logbook'>) {
  return useQuery({
    queryKey: [LOCAL_DATA, 'sites', me.diver.id],
    queryFn: () => logbook.readSites(),
  });
}
