import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';

import { SignedInGate } from '@/features/auth/components/SessionGates';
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
          <DiveNoticeProvider>
            <Stack screenOptions={options}>
              <Stack.Screen name="dives/new" options={modalOptions} />
              <Stack.Screen name="dives/[id]/edit" options={modalOptions} />
              <Stack.Screen name="delete-account" options={modalOptions} />
            </Stack>
          </DiveNoticeProvider>
        </SyncProvider>
      </QueryClientProvider>
    </SignedInGate>
  );
}
