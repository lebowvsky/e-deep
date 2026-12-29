import { dismissLostChange, dismissSiteMerge, type LocalStore } from '@e-deep/client/sync';
import { useRouter } from 'expo-router';
import { useRef, type ComponentRef } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { useSync } from '@/features/sync/SyncProvider';
import { ConnectionClosingError } from '@/shared/lib/db/transaction';
import type { LostChange, MergedSite } from '@/shared/lib/localStore/logbook';
import { speakFrom } from '@/shared/lib/speakFrom';
import { InlineLink } from '@/shared/ui/InlineLink';
import { theme } from '@/theme/theme';

import { LOG_ROUTES } from '../logRoutes';
import { lostChangeText, mergedSiteText } from '../noticeText';
import { LogNotice } from './LogNotice';

interface LogNoticesProps {
  session: SignedInSession;
  lostChanges: LostChange[];
  mergedSites: MergedSite[];
  /** The last one is gone, with the button that had the focus of the screen readers. */
  onLastRead: () => void;
}

/** What a sync did that the diver must know (screen 63), at the top of the log until « J'ai compris ». */
export function LogNotices({ session, lostChanges, mergedSites, onLastRead }: LogNoticesProps) {
  const { sendLocalWrite } = useSync();
  const router = useRouter();
  const nodes = useRef(new Map<string, ComponentRef<typeof View> | null>());
  const nodeOf = (id: string) => (node: ComponentRef<typeof View> | null) => {
    nodes.current.set(id, node);
  };
  /** From the notice just read to the next one, or the one before. */
  const leave = (id: string) => {
    const ids = [...lostChanges, ...mergedSites].map((notice) => notice.id);
    const index = ids.indexOf(id);
    const neighbour = [...ids.slice(index + 1), ...ids.slice(0, index).reverse()]
      .map((other) => nodes.current.get(other))
      .find((node) => node);
    if (neighbour) speakFrom(neighbour);
    else onLastRead();
  };
  const dismiss = async (id: string, remove: (store: LocalStore) => Promise<unknown>) => {
    try {
      await remove(session.localWrites);
      await sendLocalWrite();
      leave(id);
    } catch (error) {
      // The session has ended: its screens are leaving.
      if (error instanceof ConnectionClosingError) return;
      Alert.alert('L’avis n’a pas pu être retiré', 'Réessaie.');
    }
  };

  if (lostChanges.length === 0 && mergedSites.length === 0) return null;
  return (
    <View style={styles.notices}>
      {lostChanges.map((change) => (
        <LogNotice key={change.id} ref={nodeOf(change.id)} notice={lostChangeText(change)}>
          <InlineLink
            label="J’ai compris"
            onPress={() =>
              void dismiss(change.id, (store) =>
                dismissLostChange(store, change.id, change.writtenAt),
              )
            }
          />
        </LogNotice>
      ))}
      {mergedSites.map((site) => (
        <LogNotice key={site.id} ref={nodeOf(site.id)} notice={mergedSiteText(site)}>
          <InlineLink
            label="Voir le site"
            spoken={`Voir le site, ${site.into.name}`}
            onPress={() =>
              router.navigate({ pathname: LOG_ROUTES.dives.site, params: { id: site.into.id } })
            }
          />
          <InlineLink
            label="J’ai compris"
            onPress={() => void dismiss(site.id, (store) => dismissSiteMerge(store, site.id))}
          />
        </LogNotice>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  notices: {
    gap: theme.space[3],
    paddingBottom: theme.space[3],
  },
});
