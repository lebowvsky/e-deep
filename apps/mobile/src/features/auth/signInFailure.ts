// What a failed sign-in becomes on screen. The classification and the wait of a 429 come from
// @e-deep/client/session, as on the web; the words are the app's (no password reset in the app).
import { ApiError } from '@e-deep/client/http';
import { AuthError, toSubmitFailure, type SubmitFailure } from '@e-deep/client/session';

import { DatabaseNotEncryptedError } from '@/shared/lib/db/database';

export type SignInFailure =
  | SubmitFailure
  /** SQLCipher is missing: the app refuses to store anything in clear (D57). */
  | { code: 'not-encrypted' };

/** The failure to show for an error thrown by `signIn`. Never reads the error's message. */
export function toSignInFailure(
  error: unknown,
  submitted: { email: string; password: string },
  now: number,
): SignInFailure {
  if (error instanceof DatabaseNotEncryptedError) return { code: 'not-encrypted' };
  if (error instanceof AuthError || error instanceof ApiError) {
    return toSubmitFailure(error, submitted, now, 'current');
  }
  return { code: 'unexpected' };
}

export const GENERIC_MESSAGE = 'Une erreur est survenue. Réessaie dans un instant.';

/**
 * The text above the fields, `null` when there is none: a failure said on a field, or a throttling
 * whose wait is over (`retryLeft`, seconds). The wait is said once, never counted down in the text:
 * a screen reader would announce it again every second.
 */
export function signInMessage(failure: SignInFailure | null, retryLeft: number): string | null {
  switch (failure?.code) {
    case undefined:
    case 'invalid-fields':
      return null;
    case 'invalid-credentials':
      return 'E-mail ou mot de passe incorrect.';
    case 'too-many-attempts':
      if (failure.retryIn === null) return 'Trop de tentatives. Réessaie dans quelques minutes.';
      return retryLeft > 0 ? `Trop de tentatives. Réessaie dans ${failure.retryIn}.` : null;
    case 'network':
      return 'Connexion impossible. Vérifie ta connexion et réessaie.';
    case 'not-encrypted':
      return 'Cet appareil ne permet pas de chiffrer tes données : la connexion est impossible.';
    case 'registration-closed':
    case 'email-taken':
    case 'unexpected':
      return GENERIC_MESSAGE;
  }
}
