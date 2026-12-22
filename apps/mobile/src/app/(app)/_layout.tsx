import { Slot } from 'expo-router';

import { SignedInGate } from '@/features/auth/components/SessionGates';

export default function SignedInLayout() {
  return (
    <SignedInGate>
      <Slot />
    </SignedInGate>
  );
}
