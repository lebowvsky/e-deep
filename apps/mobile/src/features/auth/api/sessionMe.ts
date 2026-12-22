// What the app reads of `MeResponse` and `MobileLoginResponse` (@e-deep/shared), checked at the
// boundary. Only the fields the app uses are checked and typed: the rest of the answer is ignored.
import { isDateString, isOneOf, isRecord, isString } from '@e-deep/client/guards';
import type { MeResponse, OnboardingStatus } from '@e-deep/shared';

import { isDiverId } from '@/shared/lib/diverId';

/**
 * The signed-in diver, as the app uses it. Policy versions stay plain strings: the app only compares
 * them, and a version published by the API after this build must not make every sign-in fail.
 */
export interface SessionMe {
  account: { role: MeResponse['account']['role'] };
  diver: Pick<MeResponse['diver'], 'id' | 'firstName'>;
  consent: { policyVersion: string } | null;
  currentPolicyVersion: string;
  onboarding: OnboardingStatus;
}

/** The 200 of `POST /api/mobile/auth/login`, as the app uses it. */
export interface LoginSession {
  token: string;
  expiresAt: string;
  me: SessionMe;
}

/** `edm_` + 43 base64url characters (32 random bytes), the only token the API accepts (D51). */
const TOKEN_FORMAT = /^edm_[A-Za-z0-9_-]{43}$/;

const ONBOARDING_STATUSES: readonly OnboardingStatus[] = [
  'profile-required',
  'consent-required',
  'complete',
];

const isNonEmptyString = (value: unknown): value is string => isString(value) && value !== '';

function isConsent(value: unknown): value is SessionMe['consent'] {
  return value === null || (isRecord(value) && isNonEmptyString(value.policyVersion));
}

/** A diver account (never staff), its diver id a lowercase UUID: it becomes a file name (D57). */
export function isSessionMe(value: unknown): value is SessionMe {
  if (!isRecord(value) || !isRecord(value.account) || !isRecord(value.diver)) return false;
  const { account, diver } = value;
  return (
    account.role === 'diver' &&
    isString(diver.id) &&
    isDiverId(diver.id) &&
    isNonEmptyString(diver.firstName) &&
    isConsent(value.consent) &&
    isNonEmptyString(value.currentPolicyVersion) &&
    isOneOf(value.onboarding, ONBOARDING_STATUSES)
  );
}

export function isLoginSession(value: unknown): value is LoginSession {
  return (
    isRecord(value) &&
    isString(value.token) &&
    TOKEN_FORMAT.test(value.token) &&
    isDateString(value.expiresAt) &&
    isSessionMe(value.me)
  );
}

/**
 * The profile or the consent is not done, or the consent is for an older policy: in M0 the app does
 * neither, the diver finishes on the web.
 */
export function needsWebOnboarding(me: SessionMe): boolean {
  return (
    me.onboarding !== 'complete' ||
    me.consent === null ||
    me.consent.policyVersion !== me.currentPolicyVersion
  );
}
