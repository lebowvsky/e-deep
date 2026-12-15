// The `authClient` port (D41): what the web front asks the API about the session. The app uses the
// HTTP adapter (`api/httpAuthClient.ts`); the tests and the dev `?state=` forcing use the in-memory
// fake (`mocks/fakeAuthClient.ts`), never bundled as a simulated session. No `refresh`: the session
// is an opaque `HttpOnly` cookie (D33), JS never holds a token.
import type {
  CertificationLevelListResponse,
  ChangePasswordRequest,
  ConsentGrantRequest,
  DeleteAccountRequest,
  LoginRequest,
  MeResponse,
  OnboardingRequest,
  RegisterRequest,
  RegistrationStatusResponse,
} from '@e-deep/shared';
import type { RequestOptions } from '@e-deep/client/http';

export interface AuthClient {
  /** `GET /api/me`. Rejects with `AuthError('unauthenticated')` without a session. */
  me(options?: RequestOptions): Promise<MeResponse>;
  /** `POST /api/auth/login`: opens a session (cookie set by the API). */
  login(request: LoginRequest): Promise<MeResponse>;
  /** `GET /api/auth/registration`: whether the sign-up is open (D75). */
  registrationStatus(options?: RequestOptions): Promise<RegistrationStatusResponse>;
  /** `POST /api/auth/register`: creates the account and opens a session (`profile-required`). */
  signup(request: RegisterRequest): Promise<MeResponse>;
  /** `POST /api/auth/logout`: idempotent. */
  logout(): Promise<void>;
  /** `POST /api/me/onboarding`, from `/welcome`. */
  completeOnboarding(request: OnboardingRequest): Promise<MeResponse>;
  /** `POST /api/me/consents`: re-consent to the current policy version. */
  grantConsent(request: ConsentGrantRequest): Promise<MeResponse>;
  /** `GET /api/certification-levels`: the levels selectable at `/welcome`. */
  certificationLevels(options?: RequestOptions): Promise<CertificationLevelListResponse>;
  /**
   * `PUT /api/me/password`: the other sessions are closed, this one goes on (the API sets its new
   * cookie). `invalid-credentials` when the current password is wrong.
   */
  changePassword(request: ChangePasswordRequest): Promise<void>;
  /** `POST /api/auth/logout-all`: closes every session of the account, this one included. */
  logoutAll(): Promise<void>;
  /** `DELETE /api/me`: erases the account and its logbook (D38). `invalid-credentials` on a wrong password. */
  deleteAccount(request: DeleteAccountRequest): Promise<void>;
}
