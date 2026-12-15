// The expected refusals of the auth calls (docs/plans/auth.md §3), whatever the client (web cookie,
// mobile Bearer): one variant per API code, raised as an `AuthError`.
import type { ApiError, ApiFieldErrorCodes } from '../http';

/** An expected refusal of an auth call, one variant per API code (docs/plans/auth.md §3). */
export type AuthFailure =
  /** No (or no longer a) session. */
  | { code: 'unauthenticated' }
  /** Wrong email or password, always the same answer (no account enumeration). */
  | { code: 'invalid-credentials' }
  /** Throttled (D35); `retryAfterS` from `Retry-After`, `null` when the API did not say. */
  | { code: 'too-many-attempts'; retryAfterS: number | null }
  /** Closed beta (D39). */
  | { code: 'registration-closed' }
  | { code: 'email-taken' }
  /** `/me/onboarding` called twice. */
  | { code: 'onboarding-complete' }
  /** Per-field codes (`fieldErrors.password`: `too-short`, `compromised`…). */
  | { code: 'validation-failed'; fieldErrors: ApiFieldErrorCodes };

export type AuthFailureCode = AuthFailure['code'];

/** Typed failure of an `AuthClient` call. Anything else (network, timeout, 5xx) is an `ApiError`. */
export class AuthError extends Error {
  override readonly name = 'AuthError';
  readonly failure: AuthFailure;

  constructor(failure: AuthFailure, options: { cause?: unknown } = {}) {
    super(`Authentication refused: ${failure.code}.`, { cause: options.cause });
    this.failure = failure;
  }
}

/** `error` is an `AuthError` of `code`, its failure narrowed to that variant. */
export function isAuthFailure<C extends AuthFailureCode>(
  error: unknown,
  code: C,
): error is AuthError & { failure: Extract<AuthFailure, { code: C }> } {
  return error instanceof AuthError && error.failure.code === code;
}

/** The failure an HTTP error stands for, `null` when it is not an expected auth refusal. */
export function toAuthFailure(error: ApiError): AuthFailure | null {
  if (error.kind !== 'http') return null;
  switch (error.status) {
    case 400:
      return error.code === 'validation-failed'
        ? { code: 'validation-failed', fieldErrors: error.fieldErrors ?? {} }
        : null;
    case 401:
      // Any other 401 (no code: a proxy) still means there is no session.
      return error.code === 'invalid-credentials'
        ? { code: 'invalid-credentials' }
        : { code: 'unauthenticated' };
    case 403:
      return error.code === 'registration-closed' ? { code: 'registration-closed' } : null;
    case 409:
      if (error.code === 'email-taken') return { code: 'email-taken' };
      return error.code === 'onboarding-complete' ? { code: 'onboarding-complete' } : null;
    case 429:
      return { code: 'too-many-attempts', retryAfterS: error.retryAfterS ?? null };
    default:
      return null;
  }
}
