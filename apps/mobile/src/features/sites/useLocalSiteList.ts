import { useMemo } from 'react';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { useLocalSites, useLogbook } from '@/features/dives/hooks/useLogbook';

import { localSitesOf } from './localSites';

/** Every site of the device with its dives, read again after each sync cycle. */
export function useLocalSiteList(session: SignedInSession) {
  const sites = useLocalSites(session);
  const log = useLogbook(session);
  const data = useMemo(() => {
    if (sites.data === undefined || log.data === undefined) return undefined;
    return {
      sites: localSitesOf(sites.data, log.data),
      /** Of the whole log: the accent marks the diver's record, ties included. */
      recordDepthM: log.data.reduce<number | null>(
        (deepest, { depthMaxM }) => Math.max(deepest ?? 0, depthMaxM),
        null,
      ),
    };
  }, [sites.data, log.data]);
  return {
    data,
    isError: sites.isError || log.isError,
    refetch: () => {
      void sites.refetch();
      void log.refetch();
    },
  };
}
