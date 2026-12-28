import { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';

import { useSession } from '@/features/auth/session/SessionProvider';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import { noteOf } from '@/features/sync/syncStatus';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';

import { FirstDownload } from './FirstDownload';
import { Logbook } from './Logbook';
import { Page } from './Page';

const DOWNLOAD_FAILED = 'Le téléchargement n’a pas abouti';

/**
 * The « Carnet » tab (screens 10 to 15), read from the local base. Its title is the native
 * header's. A log never downloaded whole is not shown: the diver would miss dives without knowing.
 */
export function LogbookScreen() {
  const session = useSession();
  const sync = useSync();
  // Only rendered under `SignedInGate`; the narrowing is for the types.
  if (session.status !== 'signed-in') return null;
  if (sync.hasLog === true) return <Logbook session={session} sync={sync} />;
  if (!sync.isRunning && sync.issue !== null) return <DownloadFailed sync={sync} />;
  return (
    <Page>
      {sync.hasLog === false ? <FirstDownload receivedDives={sync.receivedDives} /> : null}
    </Page>
  );
}

function DownloadFailed({ sync: { issue, refresh } }: { sync: Sync }) {
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(DOWNLOAD_FAILED);
  }, []);
  return (
    <Page>
      <EmptyState
        icon="syncFailed"
        title={DOWNLOAD_FAILED}
        message={
          (issue === null ? null : noteOf(issue)) ??
          'Il faut du réseau pour ce premier chargement. Rien n’est perdu : ton carnet est toujours sur ton compte.'
        }
      >
        <Button label="Réessayer" onPress={() => void refresh()} />
      </EmptyState>
    </Page>
  );
}
