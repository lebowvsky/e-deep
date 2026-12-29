import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard } from 'react-native';

import { currentPasswordError, emailError, serverFieldError } from '@e-deep/client/session';

import { confirmDiverChange } from '../dataLossAlerts';
import { useSession } from '../session/SessionProvider';
import {
  formatWait,
  signInMessage,
  spokenWaitMessage,
  toSignInFailure,
  waitMessage,
  type SignInFailure,
} from '../signInFailure';
import { useCountdown } from './useCountdown';

export type SignInField = 'email' | 'password';

export const SIGNING_IN = 'Connexion en cours';
export const CAN_RETRY = 'Tu peux réessayer';

/** Queued, after the field that takes the focus: its name does not hold the error yet. */
const say = (message: string) =>
  AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });

/** The message above the fields: see `AlertBanner`. */
export interface SignInAlert {
  message: string;
  tone: 'danger' | 'warning';
  spoken?: string;
  takesFocus: boolean;
}

/** `retryLeft`: seconds before a new try, `0` without a wait. `wait`: how long it was at first. */
function alertOf(
  failure: SignInFailure | null,
  retryLeft: number,
  wait: number,
): SignInAlert | null {
  if (retryLeft > 0) {
    return {
      message: waitMessage(retryLeft),
      spoken: spokenWaitMessage(wait),
      tone: 'warning',
      takesFocus: false,
    };
  }
  const message = signInMessage(failure, 0);
  if (message === null) return null;
  const tone = failure?.code === 'too-many-attempts' ? 'warning' : 'danger';
  return { message, tone, takesFocus: true };
}

/**
 * The sign-in form: values, checks before sending (as on the web), submission and its failure.
 * `focusField` moves the focus to the first field refused by the checks.
 */
export function useSignInForm(focusField: (field: SignInField) => void) {
  const session = useSession();
  const { signIn } = session;
  const unsyncedCount =
    session.status === 'signed-out' ? (session.lock?.unsyncedCount ?? null) : null;
  const [email, setEmailValue] = useState('');
  const [password, setPasswordValue] = useState('');
  const [checks, setChecks] = useState<Record<SignInField, string | null>>({
    email: null,
    password: null,
  });
  const [failure, setFailure] = useState<SignInFailure | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Set synchronously: two presses within one render both see `isSubmitting` false, and a second
  // sign-in would open a server session that nothing revokes.
  const isSubmittingRef = useRef(false);

  const until = failure?.code === 'too-many-attempts' ? failure.until : null;
  const retryLeft = useCountdown(until);
  const isLocked = retryLeft > 0;
  /** The whole wait, in seconds: what is said of it does not change every second. */
  const [wait, setWait] = useState(0);

  const wasLocked = useRef(false);
  useEffect(() => {
    if (wasLocked.current && !isLocked) AccessibilityInfo.announceForAccessibility(CAN_RETRY);
    wasLocked.current = isLocked;
  }, [isLocked]);

  // A check is shown until its field changes; a server refusal while its value is the one refused.
  const fieldError = (field: SignInField, value: string) =>
    checks[field] ??
    (failure?.code === 'invalid-fields' ? serverFieldError(failure, field, value) : null);

  const setEmail = (value: string) => {
    setEmailValue(value);
    setChecks((previous) => ({ ...previous, email: null }));
  };
  const setPassword = (value: string) => {
    setPasswordValue(value);
    setChecks((previous) => ({ ...previous, password: null }));
  };

  const submit = async () => {
    if (isSubmittingRef.current || isLocked) return;
    setFailure(null);
    const next = { email: emailError(email), password: currentPasswordError(password) };
    setChecks(next);
    const firstError = next.email ?? next.password;
    if (firstError !== null) {
      focusField(next.email !== null ? 'email' : 'password');
      say(firstError);
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    // The message of a failure is above the fields: the keyboard would leave it out of sight.
    Keyboard.dismiss();
    AccessibilityInfo.announceForAccessibility(SIGNING_IN);
    const submitted = { email: email.trim(), password };
    try {
      const isSignedIn = await signIn(submitted.email, submitted.password, () =>
        confirmDiverChange(unsyncedCount),
      );
      // On success the session changes and the sign-in route is left: nothing more to do here.
      if (isSignedIn) return;
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    } catch (error) {
      const now = Date.now();
      const refused = toSignInFailure(error, submitted, now);
      setFailure(refused);
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      // Unless it was corrected in the meantime.
      if (refused.code === 'invalid-credentials') {
        setPasswordValue((current) => (current === submitted.password ? '' : current));
      }
      if (refused.code === 'invalid-fields') {
        const message =
          serverFieldError(refused, 'email', submitted.email) ??
          serverFieldError(refused, 'password', submitted.password);
        if (message !== null) say(message);
      }
      if (refused.code === 'too-many-attempts' && refused.until !== null && refused.until > now) {
        const seconds = Math.ceil((refused.until - now) / 1000);
        setWait(seconds);
        AccessibilityInfo.announceForAccessibility(spokenWaitMessage(seconds));
      }
    }
  };

  return {
    email,
    password,
    setEmail,
    setPassword,
    emailError: fieldError('email', email.trim()),
    passwordError: fieldError('password', password),
    alert: alertOf(failure, retryLeft, wait),
    /** « 0:42 » before a new try, `null` without a wait. */
    wait: isLocked ? formatWait(retryLeft) : null,
    isSubmitting,
    isLocked,
    submit: () => void submit(),
  };
}
