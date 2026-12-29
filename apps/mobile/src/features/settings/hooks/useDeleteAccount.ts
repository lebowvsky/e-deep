import { ApiError } from '@e-deep/client/http';
import { useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard } from 'react-native';

import { useCountdown } from '@/features/auth/hooks/useCountdown';
import { useSession } from '@/features/auth/session/SessionProvider';
import { deletionTrace } from '@/features/auth/session/sessionService';
import {
  GENERIC_MESSAGE,
  signInMessage,
  toSignInFailure,
  type SignInFailure,
} from '@/features/auth/signInFailure';
import { announce } from '@/shared/lib/announce';

export const WRONG_PASSWORD = 'Mot de passe incorrect.';
export const UNREACHABLE = 'Impossible de joindre E-Deep. Vérifie ta connexion.';
export const SERVER_DOWN = 'E-Deep est momentanément indisponible. Réessaie dans quelques minutes.';
/** The API may have deleted the account: neither done, nor nothing done. */
export const UNCONFIRMED =
  'E-Deep n’a pas confirmé la suppression : ton compte est peut-être déjà supprimé. Réessaie.';
export const DELETING = 'Suppression en cours';

/** What is said above the field, unless the API gave a refusal of its own. */
function messageOf(error: unknown): string {
  switch (deletionTrace(error)) {
    case 'unconfirmed':
      return UNCONFIRMED;
    case 'failed':
      return error instanceof ApiError && error.kind === 'network' ? UNREACHABLE : SERVER_DOWN;
    case 'refused':
    case 'not-sent':
      return GENERIC_MESSAGE;
  }
}

const isPasswordRefused = (refusal: SignInFailure) =>
  refusal.code === 'invalid-credentials' || refusal.code === 'invalid-fields';

/** The deletion of the account (screen 74): the password, one request at a time, and its failure. */
export function useDeleteAccount() {
  const { deleteAccount } = useSession();
  const [password, setPasswordValue] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  // Set synchronously: two presses within one render both see `isDeleting` false.
  const isDeletingRef = useRef(false);
  /** How many times the password was refused: the field takes the focus back each time. */
  const [refusals, setRefusals] = useState(0);
  const [isRefused, setIsRefused] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [throttled, setThrottled] = useState<SignInFailure | null>(null);

  const until = throttled?.code === 'too-many-attempts' ? throttled.until : null;
  const retryLeft = useCountdown(until);
  const isLocked = retryLeft > 0;

  const fail = (error: unknown) => {
    const refusal = toSignInFailure(error, { email: '', password }, Date.now());
    if (isPasswordRefused(refusal)) {
      setPasswordValue('');
      setIsRefused(true);
      setRefusals((previous) => previous + 1);
      return;
    }
    if (refusal.code === 'too-many-attempts') {
      setThrottled(refusal);
      announce(signInMessage(refusal, Number.POSITIVE_INFINITY) ?? GENERIC_MESSAGE);
      return;
    }
    const message = messageOf(error);
    setFailure(message);
    announce(message);
  };

  const submit = async () => {
    if (isDeletingRef.current || isLocked || password === '') return;
    isDeletingRef.current = true;
    Keyboard.dismiss();
    setIsDeleting(true);
    setFailure(null);
    setThrottled(null);
    AccessibilityInfo.announceForAccessibility(DELETING);
    try {
      // On success the session ends and the screen is left.
      await deleteAccount(password);
    } catch (error) {
      fail(error);
    }
    isDeletingRef.current = false;
    setIsDeleting(false);
  };

  return {
    password,
    setPassword: (value: string) => {
      setPasswordValue(value);
      setIsRefused(false);
    },
    passwordError: isRefused ? WRONG_PASSWORD : undefined,
    refusals,
    message: failure ?? signInMessage(throttled, retryLeft),
    isDeleting,
    isLocked,
    submit: () => void submit(),
  };
}
