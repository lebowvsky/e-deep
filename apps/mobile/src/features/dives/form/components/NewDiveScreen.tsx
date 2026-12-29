import { useMemo } from 'react';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import type { Sync } from '@/features/sync/SyncProvider';

import { LogGate } from '../../components/LogGate';
import { Page } from '../../components/Page';
import { UnreadableLog } from '../../components/UnreadableLog';
import { useLocalSites, useLogbook } from '../../hooks/useLogbook';
import { siteChoicesOf } from '../siteChoices';
import { DiveForm } from './DiveForm';

/** « Nouvelle plongée »: once the log is there, whose sites and dates the form needs. */
export function NewDiveScreen() {
  return <LogGate>{(session, sync) => <NewDive session={session} sync={sync} />}</LogGate>;
}

function NewDive({ session, sync }: { session: SignedInSession; sync: Sync }) {
  const log = useLogbook(session);
  const sites = useLocalSites(session);
  const siteChoices = useMemo(
    () => (log.data && sites.data ? siteChoicesOf(sites.data, log.data) : null),
    [log.data, sites.data],
  );
  // Read again after each sync: a later failure must not take the entry away.
  if (log.data !== undefined && siteChoices !== null) {
    return <DiveForm session={session} sync={sync} log={log.data} siteChoices={siteChoices} />;
  }
  const retry = () => {
    void log.refetch();
    void sites.refetch();
  };
  return <Page>{log.isError || sites.isError ? <UnreadableLog onRetry={retry} /> : null}</Page>;
}
