import { accountStepOf } from '@/features/auth/api/sessionMe';
import { useSession, type SignedInSession } from '@/features/auth/session/SessionProvider';
import { useNativeSplash } from '@/features/startup/useNativeSplash';
import { useSync } from '@/features/sync/SyncProvider';

import { useLogbook } from '../hooks/useLogbook';

/** Lets the native splash screen go once the log is read, not over an empty page (`StartupEnd`). */
export function LogStartupEnd() {
  const session = useSession();
  if (session.status !== 'signed-in') return null;
  // The step is shown instead of the log, which is not read before it.
  return accountStepOf(session.me) === null ? <LogRead session={session} /> : <NoLogToWait />;
}

function LogRead({ session }: { session: SignedInSession }) {
  const { hasLog, isRunning, issue } = useSync();
  const { isPending } = useLogbook(session);
  // Not downloaded yet, or unreadable: `LogGate` has that to show.
  const isUnknown = hasLog === undefined && (isRunning || issue === null);
  useNativeSplash(isUnknown || (hasLog === true && isPending));
  return null;
}

function NoLogToWait() {
  useNativeSplash(false);
  return null;
}
