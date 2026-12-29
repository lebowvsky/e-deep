import type { ReactNode } from 'react';
import { Redirect } from 'expo-router';

import { StartupScreen } from '@/shared/ui/StartupScreen';

import { useSession } from '../session/SessionProvider';
import { SessionUnavailableScreen } from './SessionUnavailableScreen';

/** The screens of a signed-in diver: the sign-in otherwise, the start-up screen while it is not known. */
export function SignedInGate({ children }: { children: ReactNode }) {
  const session = useSession();
  switch (session.status) {
    case 'signed-in':
      return children;
    case 'signed-out':
      return <Redirect href="/login" />;
    case 'loading':
      return <StartupScreen />;
    case 'unavailable':
      return (
        <SessionUnavailableScreen
          reason={session.reason}
          onRetry={session.retry}
          onSignOut={session.signOut}
        />
      );
  }
}

/** The sign-in screens: shown signed out only, the app (`/`) takes every other state. */
export function SignedOutGate({ children }: { children: ReactNode }) {
  const { status } = useSession();
  if (status === 'signed-out') return children;
  if (status === 'loading') return <StartupScreen />;
  return <Redirect href="/" />;
}
