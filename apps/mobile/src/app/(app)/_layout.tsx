import { Slot } from 'expo-router';

import { SignedInGate } from '@/features/auth/components/SessionGates';
import { SyncProvider } from '@/features/sync/SyncProvider';

export default function SignedInLayout() {
  return (
    <SignedInGate>
      <SyncProvider>
        <Slot />
      </SyncProvider>
    </SignedInGate>
  );
}
