import { QueryClientProvider } from '@tanstack/react-query';
import { Slot } from 'expo-router';

import { SignedInGate } from '@/features/auth/components/SessionGates';
import { SyncProvider } from '@/features/sync/SyncProvider';
import { queryClient } from '@/shared/lib/query/queryClient';

export default function SignedInLayout() {
  return (
    <SignedInGate>
      <QueryClientProvider client={queryClient}>
        <SyncProvider>
          <Slot />
        </SyncProvider>
      </QueryClientProvider>
    </SignedInGate>
  );
}
