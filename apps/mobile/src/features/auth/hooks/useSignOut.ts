import { useRef, useState } from 'react';

import { announce } from '@/shared/lib/announce';

export const SIGN_OUT_FAILED = 'La déconnexion n’a pas abouti. Réessaie.';

/**
 * The state of a button that ends the session, or erases the device (`failedText`): busy while it runs; when the token may still be on the device
 * (`SignOutError`), the screen stays, says so, and the button can be pressed again. On success the
 * session changes and the screen is left.
 */
export function useSignOut(signOut: () => Promise<void>, failedText: string = SIGN_OUT_FAILED) {
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  // Set synchronously: two presses within one render both see `isSigningOut` false.
  const isSigningOutRef = useRef(false);

  const start = () => {
    if (isSigningOutRef.current) return;
    isSigningOutRef.current = true;
    setIsSigningOut(true);
    setHasFailed(false);
    signOut()
      .catch(() => {
        setHasFailed(true);
        announce(failedText);
      })
      .finally(() => {
        // Also after a success: erasing the device stays on the sign-in screen.
        isSigningOutRef.current = false;
        setIsSigningOut(false);
      });
  };

  return {
    isSigningOut,
    failure: hasFailed ? failedText : null,
    signOut: start,
    forgetFailure: () => setHasFailed(false),
  };
}
