import { useMemo, type ReactNode } from 'react';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';

import { Page } from '../../components/Page';
import { UnreadableLog } from '../../components/UnreadableLog';
import { useLocalSites, useLogbook } from '../../hooks/useLogbook';
import type { LogbookDive } from '../../toLoggedDive';
import { siteChoicesOf, type SiteChoices } from '../siteChoices';

interface FormSourcesProps {
  session: SignedInSession;
  children: (sources: { log: readonly LogbookDive[]; siteChoices: SiteChoices }) => ReactNode;
}

/** The form once the log is there, whose dives and sites it needs. */
export function FormSources({ session, children }: FormSourcesProps) {
  const log = useLogbook(session);
  const sites = useLocalSites(session);
  const siteChoices = useMemo(
    () => (log.data && sites.data ? siteChoicesOf(sites.data, log.data) : null),
    [log.data, sites.data],
  );
  // Read again after each sync: a later failure must not take the entry away.
  if (log.data !== undefined && siteChoices !== null) {
    return children({ log: log.data, siteChoices });
  }
  const retry = () => {
    void log.refetch();
    void sites.refetch();
  };
  return <Page>{log.isError || sites.isError ? <UnreadableLog onRetry={retry} /> : null}</Page>;
}
