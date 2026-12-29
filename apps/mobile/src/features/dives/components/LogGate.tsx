import { useIsFocused } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';

import { useSession, type SignedInSession } from '@/features/auth/session/SessionProvider';
import { UpdateRequired } from '@/features/sync/components/UpdateRequired';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import { noteOf } from '@/features/sync/syncStatus';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';

import { FirstDownload } from './FirstDownload';
import { Page } from './Page';

const DOWNLOAD_FAILED = 'Le téléchargement n’a pas abouti';

interface LogGateProps {
  children: (session: SignedInSession, sync: Sync) => ReactNode;
}

/**
 * The log once it is downloaded whole; its first download until then (screen 15). A partial log is
 * not shown: the diver would miss dives without knowing.
 */
export function LogGate({ children }: LogGateProps) {
  const session = useSession();
  const sync = useSync();
  // Two tabs wait for the log: only the one in front says it.
  const isFocused = useIsFocused();
  // Only rendered under `SignedInGate`; the narrowing is for the types.
  if (session.status !== 'signed-in') return null;
  if (sync.hasLog === true) return children(session, sync);
  if (!sync.isRunning && sync.issue === 'client-outdated') {
    return (
      <Page>
        <UpdateRequired />
      </Page>
    );
  }
  if (!sync.isRunning && sync.issue !== null)
    return <DownloadFailed sync={sync} isSpoken={isFocused} />;
  return (
    <Page>
      {sync.hasLog === false ? (
        <FirstDownload receivedDives={sync.receivedDives} isSpoken={isFocused} />
      ) : null}
    </Page>
  );
}

function DownloadFailed({ sync: { issue, refresh }, isSpoken }: { sync: Sync; isSpoken: boolean }) {
  useEffect(() => {
    if (isSpoken) AccessibilityInfo.announceForAccessibility(DOWNLOAD_FAILED);
  }, [isSpoken]);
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
