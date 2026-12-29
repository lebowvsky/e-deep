import { useEffect, useState } from 'react';

import { useSession } from '@/features/auth/session/SessionProvider';

import { useNativeSplash } from '../useNativeSplash';

/** Reading the log takes less: past it, whatever is there is shown. */
export const MAX_LOG_WAIT_MS = 3000;

/**
 * Lets the native splash screen go once the session is known, whatever the route. Signed in,
 * `LogStartupEnd` does, with the log to show; this one only after a while, never to stay stuck on it.
 */
export function StartupEnd() {
  const { status } = useSession();
  const isSignedIn = status === 'signed-in';
  const [isLate, setIsLate] = useState(false);
  useEffect(() => {
    if (!isSignedIn) return;
    const timer = setTimeout(() => setIsLate(true), MAX_LOG_WAIT_MS);
    return () => clearTimeout(timer);
  }, [isSignedIn]);
  useNativeSplash(status === 'loading' || (isSignedIn && !isLate));
  return null;
}
