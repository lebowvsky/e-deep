// The session calls of the API (D51 to D53): sign-in, identity, sign-out.
import { isRecord, isString } from '@e-deep/client/guards';
import { ApiError } from '@e-deep/client/http';
import { AuthError, toAuthFailure } from '@e-deep/client/session';
import type {
  ConsentGrantRequest,
  DeleteAccountRequest,
  HealthPolicyVersion,
  MobileLoginRequest,
} from '@e-deep/shared';

import { createAppApiClient } from '@/shared/lib/apiClient/apiClient';
import { isSessionToken } from '@/shared/lib/sessionToken';

import { isLoginSession, isSessionMe, type LoginSession, type SessionMe } from './sessionMe';

/** Signing out never waits long: the local purge follows whatever the answer. */
export const LOGOUT_TIMEOUT_MS = 3_000;

// The body is checked below, by `isLoginSession`: a session opened by an answer off contract must
// still be revoked.
const isAnyBody = (_value: unknown): _value is unknown => true;

/** An expected refusal as an `AuthError`, anything else as it is. */
function toRefusal(error: unknown): unknown {
  const failure = error instanceof ApiError ? toAuthFailure(error) : null;
  return failure === null ? error : new AuthError(failure, { cause: error });
}

/**
 * `POST /api/mobile/auth/login`. An expected refusal (`401 invalid-credentials`, `429`) becomes an
 * `AuthError`; network, timeout, 5xx and a body off contract stay `ApiError`s. A body off contract
 * that still carries a well-formed token has opened a session on the API: it is revoked (best
 * effort) before the failure, and nothing is stored.
 * @throws AuthError, ApiError, ApiConfigurationError
 */
export async function login(credentials: MobileLoginRequest): Promise<LoginSession> {
  const client = createAppApiClient();
  let body: unknown;
  try {
    body = await client.post('mobile/auth/login', credentials, isAnyBody);
  } catch (error) {
    throw toRefusal(error);
  }
  if (isLoginSession(body)) return body;
  if (isRecord(body) && isString(body.token) && isSessionToken(body.token)) {
    await logout(body.token).catch(() => undefined);
  }
  // The same failure as a guard refused by the client; never the token, nor the body.
  throw new ApiError('invalid-response', 'Unexpected response shape for /mobile/auth/login.');
}

/**
 * `GET /api/me` with the Bearer. A `401` calls `onUnauthenticated` before the call rejects.
 * @throws ApiError, ApiConfigurationError
 */
export async function fetchMe(token: string, onUnauthenticated: () => void): Promise<SessionMe> {
  return createAppApiClient({ token, onUnauthenticated }).get('me', isSessionMe);
}

/**
 * `POST /api/me/consents`: agrees to the health data policy `policyVersion`; the profile, up to date.
 * Agreeing again to the same version changes nothing. A `401` calls `onUnauthenticated` before the
 * call rejects.
 * @throws ApiError (`400`, `policyVersion: ['outdated']` for a version no longer current),
 * ApiConfigurationError
 */
export async function postConsent(
  token: string,
  policyVersion: HealthPolicyVersion,
  onUnauthenticated: () => void,
): Promise<SessionMe> {
  const body: ConsentGrantRequest = { purpose: 'health_data_processing', policyVersion };
  return createAppApiClient({ token, onUnauthenticated }).post('me/consents', body, isSessionMe);
}

/**
 * `POST /api/mobile/auth/logout` (204), with a short timeout.
 * @throws ApiError, ApiConfigurationError
 */
export async function logout(token: string): Promise<void> {
  await createAppApiClient({ token, timeoutMs: LOGOUT_TIMEOUT_MS }).postNoContent(
    'mobile/auth/logout',
  );
}

/**
 * `POST /api/auth/logout-all` (204): ends every session of the account, on the web too, this one
 * included. A `401` calls `onUnauthenticated` before the call rejects.
 * @throws ApiError, ApiConfigurationError
 */
export async function logoutEverywhere(
  token: string,
  onUnauthenticated: () => void,
): Promise<void> {
  await createAppApiClient({ token, onUnauthenticated }).postNoContent('auth/logout-all');
}

/**
 * `DELETE /api/me` (204), the password typed again. Two `401`s are told apart by their code: a wrong
 * password (`invalid-credentials`), and a session that is over (`unauthenticated`); neither calls a
 * session handler, the caller decides.
 * @throws AuthError, ApiError, ApiConfigurationError
 */
export async function deleteAccount(token: string, password: string): Promise<void> {
  const body: DeleteAccountRequest = { password };
  try {
    await createAppApiClient({ token }).delete('me', { body });
  } catch (error) {
    throw toRefusal(error);
  }
}
