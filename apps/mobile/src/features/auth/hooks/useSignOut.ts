import { useRef, useState } from 'react';

import { announce } from '@/shared/lib/announce';

export const SIGN_OUT_FAILED = 'La déconnexion n’a pas abouti. Réessaie.';

/**
 * A sign-out button's state: busy while it runs; when the token may still be on the device
 * (`SignOutError`), the screen stays, says so, and the button can be pressed again. On success the
 * session changes and the screen is left: nothing more to do here.
 */
export function useSignOut(signOut: () => Promise<void>) {
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  // Set synchronously: two presses within one render both see `isSigningOut` false.
  const isSigningOutRef = useRef(false);

  const start = () => {
    if (isSigningOutRef.current) return;
    isSigningOutRef.current = true;
    setIsSigningOut(true);
    setHasFailed(false);
    signOut().catch(() => {
      isSigningOutRef.current = false;
      setIsSigningOut(false);
      setHasFailed(true);
      announce(SIGN_OUT_FAILED);
    });
  };

  return { isSigningOut, failure: hasFailed ? SIGN_OUT_FAILED : null, signOut: start };
}
