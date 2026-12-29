import { useRef, useState } from 'react';

import { currentPasswordError, emailError, serverFieldError } from '@e-deep/client/session';

import { announce } from '@/shared/lib/announce';
import { confirmDiverChange } from '../dataLossAlerts';
import { useSession } from '../session/SessionProvider';
import { signInMessage, toSignInFailure, type SignInFailure } from '../signInFailure';
import { useCountdown } from './useCountdown';

export type SignInField = 'email' | 'password';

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
  const message = signInMessage(failure, retryLeft);

  // A check is shown until its field changes; a server refusal while its value is the one refused.
  const fieldError = (field: SignInField, value: string) =>
    checks[field] ??
    (failure !== null && failure.code !== 'not-encrypted'
      ? serverFieldError(failure, field, value)
      : null);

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
    const next = { email: emailError(email), password: currentPasswordError(password) };
    setChecks(next);
    const firstError = next.email ?? next.password;
    if (firstError !== null) {
      focusField(next.email !== null ? 'email' : 'password');
      announce(firstError);
      return;
    }

    isSubmittingRef.current = true;
    setFailure(null);
    setIsSubmitting(true);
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
      const refused = toSignInFailure(error, submitted, Date.now());
      setFailure(refused);
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      const text = signInMessage(refused, Number.POSITIVE_INFINITY);
      if (text !== null) announce(text);
    }
  };

  return {
    email,
    password,
    setEmail,
    setPassword,
    emailError: fieldError('email', email.trim()),
    passwordError: fieldError('password', password),
    message,
    isSubmitting,
    isLocked,
    submit: () => void submit(),
  };
}
