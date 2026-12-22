// The session calls of the API (D51 to D53): sign-in, identity, sign-out.
import { ApiError } from '@e-deep/client/http';
import { AuthError, toAuthFailure } from '@e-deep/client/session';
import type { MobileLoginRequest } from '@e-deep/shared';

import { createAppApiClient } from '@/shared/lib/apiClient/apiClient';

import { isLoginSession, isSessionMe, type LoginSession, type SessionMe } from './sessionMe';

/** Signing out never waits long: the local purge follows whatever the answer. */
export const LOGOUT_TIMEOUT_MS = 3_000;

/**
 * `POST /api/mobile/auth/login`. An expected refusal (`401 invalid-credentials`, `429`) becomes an
 * `AuthError`; network, timeout, 5xx and a body off contract stay `ApiError`s.
 * @throws AuthError, ApiError, ApiConfigurationError
 */
export async function login(credentials: MobileLoginRequest): Promise<LoginSession> {
  const client = createAppApiClient();
  try {
    return await client.post('mobile/auth/login', credentials, isLoginSession);
  } catch (error) {
    const failure = error instanceof ApiError ? toAuthFailure(error) : null;
    if (failure !== null) throw new AuthError(failure, { cause: error });
    throw error;
  }
}

/**
 * `GET /api/me` with the Bearer. A `401` calls `onUnauthenticated` before the call rejects.
 * @throws ApiError, ApiConfigurationError
 */
export async function fetchMe(token: string, onUnauthenticated: () => void): Promise<SessionMe> {
  return createAppApiClient({ token, onUnauthenticated }).get('me', isSessionMe);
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
