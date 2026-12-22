import { Slot } from 'expo-router';

import { SignedOutGate } from '@/features/auth/components/SessionGates';

export default function SignedOutLayout() {
  return (
    <SignedOutGate>
      <Slot />
    </SignedOutGate>
  );
}
