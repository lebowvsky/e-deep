// The app's HTTP client: `createApiClient` of @e-deep/client over React Native's `fetch`, with the
// API base of the build (D88). The session token goes through `ApiAuth` only: the client writes the
// `Authorization: Bearer` header itself (the API reads the scheme case-sensitively).
import { createApiClient, type ApiClient } from '@e-deep/client/http';

import { appVariant, type AppVariant } from '@/shared/config/variant';

export type ApiConfigurationProblem = 'missing' | 'invalid' | 'insecure';

/**
 * The API base URL of the build is missing, malformed, or not HTTPS outside development (D88). No
 * request is ever sent with it. The message never quotes the value.
 */
export class ApiConfigurationError extends Error {
  override readonly name = 'ApiConfigurationError';
  readonly problem: ApiConfigurationProblem;

  constructor(problem: ApiConfigurationProblem) {
    super(`The API base URL is ${problem}`);
    this.problem = problem;
  }
}

const HTTP_SCHEME = /^https?:\/\//i;
const HTTPS_SCHEME = /^https:\/\//i;

/**
 * The base URL to use in `variant`. D88 (4): only `development` may reach the API in clear (the
 * computer's API on the local network); any other variant refuses a base that is not HTTPS, which
 * also covers a debug build of another variant.
 * @throws ApiConfigurationError
 */
export function resolveApiBaseUrl(value: string | undefined, variant: AppVariant): string {
  const base = value?.trim() ?? '';
  if (base === '') throw new ApiConfigurationError('missing');
  if (!HTTP_SCHEME.test(base)) throw new ApiConfigurationError('invalid');
  if (variant !== 'development' && !HTTPS_SCHEME.test(base)) {
    throw new ApiConfigurationError('insecure');
  }
  return base;
}

/** `EXPO_PUBLIC_API_BASE_URL`, inlined by Metro: it must stay written out in full to be replaced. */
function configuredBaseUrl(): string | undefined {
  // Typed `any` by Expo: checked here.
  const value: unknown = process.env.EXPO_PUBLIC_API_BASE_URL;
  return typeof value === 'string' ? value : undefined;
}

export interface AppApiClientOptions {
  /** The session token (`edm_…`); none for the sign-in call. */
  token?: string;
  /** Maximum duration of a request; the client's default (10 s) when left out. */
  timeoutMs?: number;
  /** Called on a `401`: the session is over. A `403` (role, profile) is not one. */
  onUnauthenticated?: () => void;
}

/**
 * A client of the API for this build. Never a cookie (D52): React Native shares a cookie store with
 * the system, and the app proves its session with the Bearer alone, so every request is sent with
 * `credentials: 'omit'`, the sign-in included.
 * @throws ApiConfigurationError when the base URL of the build cannot be used.
 */
export function createAppApiClient({
  token,
  timeoutMs,
  onUnauthenticated,
}: AppApiClientOptions = {}): ApiClient {
  const baseUrl = resolveApiBaseUrl(configuredBaseUrl(), appVariant());
  try {
    return createApiClient<AbortSignal>({
      baseUrl,
      // `same-origin-cookie` stands for « no Bearer » here: the cookie is dropped by the fetch below.
      auth: token === undefined ? { kind: 'same-origin-cookie' } : { kind: 'bearer', token },
      // expo/fetch, the global fetch of SDK 58, sends the system's cookies without this.
      fetch: (url, init) => fetch(url, { ...init, credentials: 'omit' }),
      createAbortController: () => new AbortController(),
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
      ...(onUnauthenticated === undefined
        ? {}
        : {
            onSessionError: (event) => {
              if (event === 'unauthenticated') onUnauthenticated();
            },
          }),
    });
  } catch {
    // createApiClient refuses a base that is not an absolute URL; its error is replaced, typed.
    throw new ApiConfigurationError('invalid');
  }
}
