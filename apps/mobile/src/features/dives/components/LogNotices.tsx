import { dismissLostChange, dismissSiteMerge, type LocalStore } from '@e-deep/client/sync';
import { useRouter } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { useSync } from '@/features/sync/SyncProvider';
import { ConnectionClosingError } from '@/shared/lib/db/transaction';
import type { LostChange, MergedSite } from '@/shared/lib/localStore/logbook';
import { InlineLink } from '@/shared/ui/InlineLink';
import { theme } from '@/theme/theme';

import { LOG_ROUTES } from '../logRoutes';
import { lostChangeText, mergedSiteText } from '../noticeText';
import { LogNotice } from './LogNotice';

interface LogNoticesProps {
  session: SignedInSession;
  lostChanges: LostChange[];
  mergedSites: MergedSite[];
}

/** What a sync did that the diver must know (screen 63), at the top of the log until « J'ai compris ». */
export function LogNotices({ session, lostChanges, mergedSites }: LogNoticesProps) {
  const { sendLocalWrite } = useSync();
  const router = useRouter();
  const dismiss = async (remove: (store: LocalStore) => Promise<unknown>) => {
    try {
      await remove(session.localWrites);
      await sendLocalWrite();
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
        <LogNotice key={change.id} notice={lostChangeText(change)}>
          <InlineLink
            label="J’ai compris"
            onPress={() =>
              void dismiss((store) => dismissLostChange(store, change.id, change.writtenAt))
            }
          />
        </LogNotice>
      ))}
      {mergedSites.map((site) => (
        <LogNotice key={site.id} notice={mergedSiteText(site)}>
          <InlineLink
            label="Voir le site"
            spoken={`Voir le site, ${site.into.name}`}
            onPress={() =>
              router.navigate({ pathname: LOG_ROUTES.dives.site, params: { id: site.into.id } })
            }
          />
          <InlineLink
            label="J’ai compris"
            onPress={() => void dismiss((store) => dismissSiteMerge(store, site.id))}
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
