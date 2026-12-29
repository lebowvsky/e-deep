import { useQuery } from '@tanstack/react-query';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import type { LocalConflict } from '@/shared/lib/localStore/logbook';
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

/** The changes lost with their dives, still to be told; read again like the log. */
export function useLostChanges({ me, logbook }: Pick<SignedInSession, 'me' | 'logbook'>) {
  return useQuery({
    queryKey: [LOCAL_DATA, 'lost-changes', me.diver.id],
    queryFn: () => logbook.readLostChanges(),
  });
}

/** The sites merged on the web, still to be told; read again like the log. */
export function useMergedSites({ me, logbook }: Pick<SignedInSession, 'me' | 'logbook'>) {
  return useQuery({
    queryKey: [LOCAL_DATA, 'merged-sites', me.diver.id],
    queryFn: () => logbook.readMergedSites(),
  });
}

export interface DiveConflict {
  /** The version of this device; `null` when it is a deletion. */
  mine: LogbookDive | null;
  writtenAt: number | null;
  givenLevels: LocalConflict['givenLevels'];
}

/** What the diver has to choose about a dive, `null` when there is nothing; read again like the log. */
export function useConflict({ me, logbook }: Pick<SignedInSession, 'me' | 'logbook'>, id: string) {
  return useQuery({
    queryKey: [LOCAL_DATA, 'conflict', me.diver.id, id],
    queryFn: async (): Promise<DiveConflict | null> => {
      const conflict = await logbook.readConflict(id);
      if (conflict === null) return null;
      const { mine, ...rest } = conflict;
      return { mine: mine === null ? null : toLoggedDive(mine, toSelfMember(me.diver)), ...rest };
    },
    // Never the versions of an earlier conflict while those of this one are read.
    gcTime: 0,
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
