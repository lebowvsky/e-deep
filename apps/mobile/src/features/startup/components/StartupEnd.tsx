import { useSession } from '@/features/auth/session/SessionProvider';

import { useNativeSplash } from '../useNativeSplash';

/** Lets the native splash screen go once the session is known, whatever the route. */
export function StartupEnd() {
  useNativeSplash(useSession().status === 'loading');
  return null;
}
