import { useIsFocused, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { LogGate } from '@/features/dives/components/LogGate';
import { Page } from '@/features/dives/components/Page';
import { UnreadableLog } from '@/features/dives/components/UnreadableLog';
import { DiveNoticeToast } from '@/features/dives/DiveNotice';
import { LOG_ROUTES } from '@/features/dives/logRoutes';
import { useSync } from '@/features/sync/SyncProvider';

import { useLocalSiteList } from '../useLocalSiteList';
import { NoSites, SitesList } from './SitesList';
import { SitesHeader, type SitesView } from './SitesHeader';
import { SitesMap } from './SitesMap';

/** The « Sites » tab, read from the local base: on the map (screen 40) or in a list (screen 43). */
export function SitesScreen() {
  const { hasLog } = useSync();
  return (
    <>
      {hasLog === true ? null : <SitesHeader />}
      <LogGate>{(session) => <Sites session={session} />}</LogGate>
    </>
  );
}

function Sites({ session }: { session: SignedInSession }) {
  const { data, isError, refetch } = useLocalSiteList(session);
  const [view, setView] = useState<SitesView>('map');
  /** Of the list, whose field takes the place of the header; `null`: no search in progress. */
  const [search, setSearch] = useState<string | null>(null);
  const showList = useCallback(() => setView('list'), []);

  const router = useRouter();
  const openSite = useCallback(
    (id: string) => router.navigate({ pathname: LOG_ROUTES.sites.site, params: { id } }),
    [router],
  );
  const openDive = useCallback(
    (id: string) => router.navigate({ pathname: LOG_ROUTES.sites.dive, params: { id } }),
    [router],
  );

  const isSearching = search !== null && view === 'list' && !isError && data?.sites.length !== 0;

  // The tabs are mounted together: the map server is asked nothing before the diver opens this one.
  const isFocused = useIsFocused();
  const [isOpened, setIsOpened] = useState(isFocused);
  if (isFocused && !isOpened) setIsOpened(true);

  return (
    <>
      {isSearching ? null : <SitesHeader view={view} onChange={setView} />}
      {renderContent()}
      <DiveNoticeToast kind="deleted" />
    </>
  );

  function renderContent() {
    if (isError) {
      return (
        <Page>
          <UnreadableLog onRetry={refetch} />
        </Page>
      );
    }
    // Nothing is said to be empty before the first read.
    if (data === undefined) return null;
    if (data.sites.length === 0) {
      return (
        <Page>
          <NoSites onAdd={() => router.navigate('/dives/new')} />
        </Page>
      );
    }
    if (view === 'list') {
      return (
        <SitesList sites={data.sites} search={search} onSearch={setSearch} onOpen={openSite} />
      );
    }
    return isOpened ? (
      <SitesMap
        sites={data.sites}
        recordDepthM={data.recordDepthM}
        onShowList={showList}
        onOpenSite={openSite}
        onOpenDive={openDive}
      />
    ) : null;
  }
}
