// What the app reads of `MeResponse` and `MobileLoginResponse` (@e-deep/shared), checked at the
// boundary. Only the fields the app uses are checked and typed: the rest of the answer is ignored.
import { isDateString, isNullable, isOneOf, isRecord, isString } from '@e-deep/client/guards';
import type { CertificationLevelRef, MeResponse, OnboardingStatus } from '@e-deep/shared';

import { isDiverId } from '@/shared/lib/diverId';
import { isSessionToken } from '@/shared/lib/sessionToken';

export type DiverLevel = Pick<CertificationLevelRef, 'agency' | 'code'>;

/**
 * The signed-in diver, as the app uses it. Policy versions stay plain strings: the app only compares
 * them, and a version published by the API after this build must not make every sign-in fail.
 */
export interface SessionMe {
  /** `email`: absent from a profile stored by an older version of the app, like `lastName`. */
  account: { role: MeResponse['account']['role']; email?: string };
  diver: Pick<MeResponse['diver'], 'id' | 'firstName'> & {
    lastName?: string | null;
    /**
     * The level a new dive takes, `null` until onboarding. Absent from a profile stored by an older
     * version of the app, until the next `check`: it must still open the log offline.
     */
    level?: DiverLevel | null;
  };
  consent: { policyVersion: string } | null;
  currentPolicyVersion: string;
  onboarding: OnboardingStatus;
}

/** `me` with the fields of `SessionMe` only. The name and the email are kept in the encrypted database only. */
export function toStoredProfile(me: SessionMe): SessionMe {
  const { id, firstName, lastName, level } = me.diver;
  const { role, email } = me.account;
  return {
    account: { role, ...(email === undefined ? {} : { email }) },
    diver: {
      id,
      firstName,
      ...(lastName === undefined ? {} : { lastName }),
      ...(level === undefined
        ? {}
        : { level: level === null ? null : { agency: level.agency, code: level.code } }),
    },
    consent: me.consent === null ? null : { policyVersion: me.consent.policyVersion },
    currentPolicyVersion: me.currentPolicyVersion,
    onboarding: me.onboarding,
  };
}

/** The 200 of `POST /api/mobile/auth/login`, as the app uses it. */
export interface LoginSession {
  token: string;
  expiresAt: string;
  me: SessionMe;
}

const ONBOARDING_STATUSES: readonly OnboardingStatus[] = [
  'profile-required',
  'consent-required',
  'complete',
];

const isNonEmptyString = (value: unknown): value is string => isString(value) && value !== '';

function isConsent(value: unknown): value is SessionMe['consent'] {
  return value === null || (isRecord(value) && isNonEmptyString(value.policyVersion));
}

function isLevel(value: unknown): value is DiverLevel | null | undefined {
  return (
    value === null ||
    value === undefined ||
    (isRecord(value) && isNonEmptyString(value.agency) && isNonEmptyString(value.code))
  );
}

/** A diver account (never staff), its diver id a lowercase UUID: it becomes a file name (D57). */
export function isSessionMe(value: unknown): value is SessionMe {
  if (!isRecord(value) || !isRecord(value.account) || !isRecord(value.diver)) return false;
  const { account, diver } = value;
  return (
    account.role === 'diver' &&
    (account.email === undefined || isString(account.email)) &&
    isString(diver.id) &&
    isDiverId(diver.id) &&
    isNonEmptyString(diver.firstName) &&
    (diver.lastName === undefined || isNullable(isString)(diver.lastName)) &&
    isLevel(diver.level) &&
    isConsent(value.consent) &&
    isNonEmptyString(value.currentPolicyVersion) &&
    isOneOf(value.onboarding, ONBOARDING_STATUSES)
  );
}

export function isLoginSession(value: unknown): value is LoginSession {
  return (
    isRecord(value) &&
    isString(value.token) &&
    isSessionToken(value.token) &&
    isDateString(value.expiresAt) &&
    isSessionMe(value.me)
  );
}

/** What the API asks of the diver before it serves their log again. */
export type AccountStep =
  /** The profile or the first consent: on the web only (D59). */
  | 'finish-profile'
  /** The policy has changed since they agreed to it (screen 71). */
  | 'consent';

/** `null` when nothing is asked. The API alone decides (`onboarding`), nothing is computed again here. */
export function accountStepOf(me: SessionMe): AccountStep | null {
  switch (me.onboarding) {
    case 'complete':
      return null;
    case 'profile-required':
      return 'finish-profile';
    case 'consent-required':
      return 'consent';
  }
}
