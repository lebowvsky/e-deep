import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';

import { accountStepOf } from '@/features/auth/api/sessionMe';
import { SignedInGate } from '@/features/auth/components/SessionGates';
import { useSession } from '@/features/auth/session/SessionProvider';
import { LogStartupEnd } from '@/features/dives/components/LogStartupEnd';
import { DiveNoticeProvider } from '@/features/dives/DiveNotice';
import { SyncProvider } from '@/features/sync/SyncProvider';
import { queryClient } from '@/shared/lib/query/queryClient';
import { modalOptions } from '@/shared/ui/modalOptions';

const options = { headerShown: false } as const;

export default function SignedInLayout() {
  return (
    <SignedInGate>
      <QueryClientProvider client={queryClient}>
        <SyncProvider>
          <LogStartupEnd />
          <DiveNoticeProvider>
            <SignedInStack />
          </DiveNoticeProvider>
        </SyncProvider>
      </QueryClientProvider>
    </SignedInGate>
  );
}

/** A task opened by a link has the tabs under it: a modal alone would be drawn as a card. */
export const unstable_settings = { anchor: '(tabs)' };

/**
 * No entry is open while the API asks for something first: `(tabs)`, always at the bottom of the
 * stack, then shows it instead of the log (screens 54 and 71). The deletion of the account, which is
 * the refusal of the consent, stays within reach.
 */
function SignedInStack() {
  const session = useSession();
  const isLogOpen = session.status === 'signed-in' && accountStepOf(session.me) === null;
  return (
    <Stack screenOptions={options}>
      <Stack.Screen name="index" />
      <Stack.Screen name="(tabs)" />
      <Stack.Protected guard={isLogOpen}>
        <Stack.Screen name="dives/new" options={modalOptions} />
        <Stack.Screen name="dives/[id]/edit" options={modalOptions} />
      </Stack.Protected>
      <Stack.Screen name="delete-account" options={modalOptions} />
    </Stack>
  );
}
