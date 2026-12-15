// The `AuthClient` port over the API (docs/plans/auth.md §3). Every expected refusal becomes a
// typed `AuthError`; a network failure, a timeout or a 5xx stays an `ApiError`.
import type {
  ChangePasswordRequest,
  ConsentGrantRequest,
  DeleteAccountRequest,
  LoginRequest,
  OnboardingRequest,
  RegisterRequest,
} from '@e-deep/shared';
import { ApiError, type ApiClient } from '@e-deep/client/http';
import { AuthError, toAuthFailure } from '@e-deep/client/session';
import type { AuthClient } from '../authClient';
import { isCertificationLevelListResponse } from './certificationLevelsApi';
import { isMeResponse } from './meApi';
import { isRegistrationStatusResponse } from './registrationApi';

/** Runs `call`, its expected refusals rethrown as `AuthError`. */
async function mapped<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    const failure = error instanceof ApiError ? toAuthFailure(error) : null;
    throw failure === null ? error : new AuthError(failure, { cause: error });
  }
}

export function createHttpAuthClient(apiClient: ApiClient): AuthClient {
  return {
    me: (options) => mapped(() => apiClient.get('me', isMeResponse, options)),
    login: (request: LoginRequest) =>
      mapped(() => apiClient.post('auth/login', request, isMeResponse)),
    signup: (request: RegisterRequest) =>
      mapped(() => apiClient.post('auth/register', request, isMeResponse)),
    logout: () => mapped(() => apiClient.postNoContent('auth/logout')),
    completeOnboarding: (request: OnboardingRequest) =>
      mapped(() => apiClient.post('me/onboarding', request, isMeResponse)),
    grantConsent: (request: ConsentGrantRequest) =>
      mapped(() => apiClient.post('me/consents', request, isMeResponse)),
    registrationStatus: (options) =>
      mapped(() => apiClient.get('auth/registration', isRegistrationStatusResponse, options)),
    certificationLevels: (options) =>
      mapped(() =>
        apiClient.get('certification-levels', isCertificationLevelListResponse, options),
      ),
    changePassword: (request: ChangePasswordRequest) =>
      mapped(() => apiClient.putNoContent('me/password', request)),
    logoutAll: () => mapped(() => apiClient.postNoContent('auth/logout-all')),
    deleteAccount: (request: DeleteAccountRequest) =>
      mapped(() => apiClient.delete('me', { body: request })),
  };
}
