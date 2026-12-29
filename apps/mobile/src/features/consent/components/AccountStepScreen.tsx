import { isKnownHealthPolicyVersion } from '@e-deep/client/consent';

import { accountStepOf } from '@/features/auth/api/sessionMe';
import { useSession } from '@/features/auth/session/SessionProvider';

import { ConsentScreen } from './ConsentScreen';
import { FinishOnWebScreen } from './FinishOnWebScreen';

/**
 * What the API asks of the diver before their log is served again, in place of the log, without a
 * network too. An app older than the policy does not have its text: that consent is given on the web.
 */
export function AccountStepScreen() {
  const session = useSession();
  // Only rendered under `SignedInGate`; the narrowing is for the types.
  if (session.status !== 'signed-in') return null;
  const step = accountStepOf(session.me);
  if (step === null) return null;
  if (step === 'finish-profile') return <FinishOnWebScreen reason="profile" />;
  const { currentPolicyVersion } = session.me;
  return isKnownHealthPolicyVersion(currentPolicyVersion) ? (
    <ConsentScreen session={session} policyVersion={currentPolicyVersion} />
  ) : (
    <FinishOnWebScreen reason="consent" />
  );
}
