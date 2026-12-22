// Test data of the session: API answers as the server sends them, and a fake `fetch` routing them.
import type { MeResponse, MobileLoginResponse } from '@e-deep/shared';

export const API_BASE_URL = 'https://api.example.test/api';
export const DIVER_ID = '0193f3a8-7c2e-7a41-9b2d-5e8f1c3a6d40';
export const OTHER_DIVER_ID = '0193f3a8-7c2e-7a41-9b2d-5e8f1c3a6d41';
/** `edm_` + 43 base64url characters, like a real token. */
export const TOKEN = `edm_${'Ab3_-'.repeat(8)}Ab3`;
export const EMAIL = 'lea.marin@example.test';
export const PASSWORD = 'correct horse battery staple';

// `process` is typed `any` by Expo: its environment is checked once here.
const isEnvironment = (value: unknown): value is Record<string, string | undefined> =>
  typeof value === 'object' && value !== null;
const processEnv: unknown = process.env;
if (!isEnvironment(processEnv)) throw new Error('process.env is missing');
const environment = processEnv;
const ORIGINAL_API_BASE_URL = environment.EXPO_PUBLIC_API_BASE_URL;

/** Sets `EXPO_PUBLIC_API_BASE_URL` (removed when `undefined`), read by the app at each request. */
export function setApiBaseUrl(value: string | undefined): void {
  if (value === undefined) delete environment.EXPO_PUBLIC_API_BASE_URL;
  else environment.EXPO_PUBLIC_API_BASE_URL = value;
}

/** Puts back the value the test run started with. */
export function restoreApiBaseUrl(): void {
  setApiBaseUrl(ORIGINAL_API_BASE_URL);
}

export function meResponse(overrides: Partial<MeResponse> = {}): MeResponse {
  return {
    account: { email: EMAIL, role: 'diver' },
    diver: {
      id: DIVER_ID,
      firstName: 'Léa',
      lastName: 'Marin',
      level: null,
      avatarUrl: null,
      handle: null,
      discoverable: false,
    },
    consent: { policyVersion: '2026-11', grantedAt: '2026-11-20T10:00:00.000Z' },
    currentPolicyVersion: '2026-11',
    onboarding: 'complete',
    ...overrides,
  };
}

export function loginResponse(me: MeResponse = meResponse()): MobileLoginResponse {
  return { token: TOKEN, expiresAt: '2027-06-18T10:00:00.000Z', me };
}

export function jsonResponse(
  status: number,
  body?: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

/** `METHOD path` (path relative to the API base, `mobile/auth/login`) → the answer, or a failure. */
export type FakeRoutes = Partial<Record<string, () => Promise<Response>>>;

/** A `fetch` that answers from `routes`; an unknown route fails like a network error. */
export function fakeFetch(routes: FakeRoutes) {
  return (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const path = url.startsWith(`${API_BASE_URL}/`) ? url.slice(API_BASE_URL.length + 1) : url;
    const answer = routes[`${init?.method ?? 'GET'} ${path}`];
    return answer === undefined
      ? Promise.reject(new TypeError('Network request failed'))
      : answer();
  };
}

/** The `Authorization` header a `fetch` call was made with. */
export function authorizationOf(init: RequestInit | undefined): string | undefined {
  const headers = init?.headers;
  if (headers === undefined || headers instanceof Headers || Array.isArray(headers)) {
    return undefined;
  }
  return headers.Authorization;
}
