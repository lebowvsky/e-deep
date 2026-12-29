import { Stack, useRouter } from 'expo-router';
import { Platform, ScrollView } from 'react-native';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { LogGate } from '@/features/dives/components/LogGate';
import { Page, pageStyles } from '@/features/dives/components/Page';
import { UnreadableLog } from '@/features/dives/components/UnreadableLog';
import { LOG_ROUTES, type LogTab } from '@/features/dives/logRoutes';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { useHeadTitle } from '@/shared/ui/useHeadTitle';

import type { LocalSite } from '../localSites';
import { useLocalSiteList } from '../useLocalSiteList';
import { SiteDetail } from './SiteDetail';

interface SiteDetailScreenProps {
  id: string;
  /** The tab it was opened in. */
  tab: LogTab;
}

/** The page of a site (screen 44), read from the local base. */
export function SiteDetailScreen({ id, tab }: SiteDetailScreenProps) {
  return <LogGate>{(session) => <LoadedSite id={id} tab={tab} session={session} />}</LogGate>;
}

function LoadedSite({ id, tab, session }: SiteDetailScreenProps & { session: SignedInSession }) {
  const { data, isError, refetch } = useLocalSiteList(session);
  if (isError) {
    return (
      <Page>
        <UnreadableLog onRetry={refetch} />
      </Page>
    );
  }
  if (data === undefined) return <Page>{null}</Page>;
  const site = data.sites.find((entry) => entry.id === id);
  if (site === undefined) return <SiteNotFound tab={tab} />;
  return <ReadySite site={site} tab={tab} recordDepthM={data.recordDepthM} />;
}

interface ReadySiteProps {
  site: LocalSite;
  tab: LogTab;
  recordDepthM: number | null;
}

function ReadySite({ site, tab, recordDepthM }: ReadySiteProps) {
  const router = useRouter();
  const { iosTitle, onHeadLayout, scrollProps } = useHeadTitle(site.name);
  return (
    <>
      <Stack.Screen options={{ title: Platform.OS === 'ios' ? iosTitle : 'Site' }} />
      <ScrollView
        testID="site-detail"
        style={pageStyles.screen}
        contentContainerStyle={pageStyles.content}
        contentInsetAdjustmentBehavior="automatic"
        {...scrollProps}
      >
        <SiteDetail
          site={site}
          recordDepthM={recordDepthM}
          onHeadLayout={onHeadLayout}
          onOpenDive={(id) => router.navigate({ pathname: LOG_ROUTES[tab].dive, params: { id } })}
        />
      </ScrollView>
    </>
  );
}

function SiteNotFound({ tab }: { tab: LogTab }) {
  const router = useRouter();
  const { home, backLabel } = LOG_ROUTES[tab];
  return (
    <Page>
      <EmptyState
        icon="search"
        title="Site introuvable"
        message="Ce site n’existe plus : il a été supprimé, ou fusionné avec un autre, sur le web."
      >
        <Button label={backLabel} onPress={() => router.dismissTo(home)} />
      </EmptyState>
    </Page>
  );
}
