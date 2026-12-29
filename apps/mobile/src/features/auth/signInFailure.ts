// What a failed sign-in becomes on screen. The classification and the wait of a 429 come from
// @e-deep/client/session, as on the web; the words are the app's (no password reset in the app).
import { ApiError } from '@e-deep/client/http';
import { AuthError, toSubmitFailure, type SubmitFailure } from '@e-deep/client/session';

import { DatabaseNotEncryptedError } from '@/shared/lib/db/database';

export type SignInFailure =
  | SubmitFailure
  /** The API answered, but could not do it (5xx). */
  | { code: 'server-down' }
  /** SQLCipher is missing: the app refuses to store anything in clear (D57). */
  | { code: 'not-encrypted' };

/** The failure to show for an error thrown by `signIn`. Never reads the error's message. */
export function toSignInFailure(
  error: unknown,
  submitted: { email: string; password: string },
  now: number,
): SignInFailure {
  if (error instanceof DatabaseNotEncryptedError) return { code: 'not-encrypted' };
  if (error instanceof ApiError && error.status !== undefined && error.status >= 500) {
    return { code: 'server-down' };
  }
  if (error instanceof AuthError || error instanceof ApiError) {
    return toSubmitFailure(error, submitted, now, 'current');
  }
  return { code: 'unexpected' };
}

export const GENERIC_MESSAGE = 'Une erreur est survenue. Réessaie dans un instant.';
export const UNREACHABLE = 'Impossible de joindre E-Deep. Vérifie ta connexion.';
export const SERVER_DOWN = 'E-Deep est momentanément indisponible. Réessaie dans quelques minutes.';

/**
 * The text above the fields, `null` when there is none: a failure said on a field, or a throttling
 * whose wait is over (`retryLeft`, seconds). The wait is not counted down in this text: a
 * screen reader would announce it again every second. `waitMessage` is the one that counts.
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
      return UNREACHABLE;
    case 'server-down':
      return SERVER_DOWN;
    case 'not-encrypted':
      return 'Cet appareil ne permet pas de chiffrer tes données : la connexion est impossible.';
    case 'registration-closed':
    case 'email-taken':
    case 'unexpected':
      return GENERIC_MESSAGE;
  }
}

/** « 0:42 », on screen. */
export function formatWait(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const count = (value: number, unit: string) => `${value} ${unit}${value > 1 ? 's' : ''}`;

/** « 1 minute 5 secondes », for the screen readers. */
function speakWait(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return [minutes > 0 ? count(minutes, 'minute') : null, rest > 0 ? count(rest, 'seconde') : null]
    .filter((part) => part !== null)
    .join(' ');
}

/** The wait after too many attempts, counted down on screen. */
export const waitMessage = (secondsLeft: number) =>
  `Trop de tentatives. Réessaie dans ${formatWait(secondsLeft)}.`;

/** The same, said once, when the wait starts. */
export const spokenWaitMessage = (seconds: number) =>
  `Trop de tentatives. Réessaie dans ${speakWait(seconds)}.`;
