import { ApiError, isApiHttpError } from '@e-deep/client/http';
import type { HealthPolicyVersion } from '@e-deep/shared';
import { useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { GENERIC_MESSAGE, SERVER_DOWN, UNREACHABLE } from '@/features/auth/signInFailure';
import { useSync } from '@/features/sync/SyncProvider';
import { announce } from '@/shared/lib/announce';

export const SAVING_CONSENT = 'Enregistrement en cours';
/** Without mockup: another version was published while this one was on screen. */
export const POLICY_CHANGED = 'La politique vient encore de changer. Relis-la avant d’accepter.';

const isOutdated = (error: unknown) =>
  isApiHttpError(error, 400) && error.fieldErrors?.policyVersion !== undefined;

function messageOf(error: unknown): string {
  if (isOutdated(error)) return POLICY_CHANGED;
  if (!(error instanceof ApiError)) return GENERIC_MESSAGE;
  if (error.kind === 'network' || error.kind === 'timeout') return UNREACHABLE;
  return (error.status ?? 0) >= 500 ? SERVER_DOWN : GENERIC_MESSAGE;
}

/** Agreeing to the policy (screen 71): one request at a time, then the sync paused until then. */
export function useGrantConsent(session: Pick<SignedInSession, 'grantConsent' | 'check'>) {
  const { refresh } = useSync();
  const [isSaving, setIsSaving] = useState(false);
  // Set synchronously: two presses within one render both see `isSaving` false.
  const isSavingRef = useRef(false);
  const [failure, setFailure] = useState<string | null>(null);

  const grant = async (version: HealthPolicyVersion) => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);
    setFailure(null);
    AccessibilityInfo.announceForAccessibility(SAVING_CONSENT);
    try {
      // On success the log takes the place of the screen.
      await session.grantConsent(version);
      void refresh();
    } catch (error) {
      // The version now asked for is read again.
      if (isOutdated(error)) await session.check().catch(() => undefined);
      const message = messageOf(error);
      setFailure(message);
      announce(message);
    }
    isSavingRef.current = false;
    setIsSaving(false);
  };

  return { isSaving, failure, grant: (version: HealthPolicyVersion) => void grant(version) };
}
