import type { MobileLoginResponse } from '@e-deep/shared';

import { loginResponse, meResponse, TOKEN } from '../testing/sessionFixtures';
import {
  isLoginSession,
  isSessionMe,
  needsWebOnboarding,
  toStoredProfile,
  type LoginSession,
  type SessionMe,
} from './sessionMe';

// Compile-time check: the API's answer fits what the app reads.
const fitsTheApp: LoginSession = loginResponse() satisfies MobileLoginResponse;

/** The login answer with another `me`, as untyped JSON. */
const withMe = (me: unknown): unknown => ({ ...loginResponse(), me });

const { account, diver, ...me } = meResponse();

describe('isLoginSession', () => {
  it('accepts the answer of the API', () => {
    expect(isLoginSession(fitsTheApp)).toBe(true);
  });

  it('accepts policy versions unknown to this build', () => {
    expect(
      isLoginSession(
        withMe({
          ...meResponse(),
          consent: { policyVersion: '2027-01', grantedAt: '2027-01-02T00:00:00.000Z' },
          currentPolicyVersion: '2027-01',
        }),
      ),
    ).toBe(true);
  });

  it.each([
    ['no prefix', TOKEN.slice(4)],
    ['a wrong prefix', `edw_${TOKEN.slice(4)}`],
    ['a missing character', TOKEN.slice(0, -1)],
    ['an extra character', `${TOKEN}A`],
    ['a non base64url character', `${TOKEN.slice(0, -1)}=`],
  ])('refuses a token with %s', (_case, token) => {
    expect(isLoginSession({ ...loginResponse(), token })).toBe(false);
  });

  it('refuses an expiry that is not a date', () => {
    expect(isLoginSession({ ...loginResponse(), expiresAt: 'tomorrow' })).toBe(false);
  });

  it('refuses an answer without me', () => {
    expect(isLoginSession(withMe(undefined))).toBe(false);
  });

  it('accepts a diver with a level, without one, and a profile stored before the app read it', () => {
    const level = { agency: 'FFESSM', code: 'N2' };
    for (const known of [
      { ...diver, level },
      { ...diver, level: null },
      { ...diver, level: undefined },
    ]) {
      expect(isLoginSession(withMe({ ...me, account, diver: known }))).toBe(true);
    }
  });

  it.each(['admin', 'support'])('refuses a %s account', (role) => {
    expect(isLoginSession(withMe({ ...me, account: { ...account, role }, diver }))).toBe(false);
  });

  it.each([
    ['an uppercase diver id', { ...diver, id: diver.id.toUpperCase() }],
    ['a diver id that is not a UUID', { ...diver, id: '../diver' }],
    ['no first name', { ...diver, firstName: undefined }],
    ['a level without a code', { ...diver, level: { agency: 'FFESSM' } }],
    ['a last name that is not text', { ...diver, lastName: 3 }],
    ['an empty first name', { ...diver, firstName: '' }],
  ])('refuses %s', (_case, brokenDiver) => {
    expect(isLoginSession(withMe({ ...me, account, diver: brokenDiver }))).toBe(false);
  });

  it.each([
    ['no onboarding status', { onboarding: undefined }],
    ['an unknown onboarding status', { onboarding: 'done' }],
    ['no consent field', { consent: undefined }],
    ['a consent without version', { consent: { grantedAt: '2026-11-20T10:00:00.000Z' } }],
    ['no current policy version', { currentPolicyVersion: undefined }],
  ])('refuses %s', (_case, change) => {
    expect(isLoginSession(withMe({ ...me, account, diver, ...change }))).toBe(false);
  });

  it('accepts a diver before onboarding (no consent yet)', () => {
    expect(
      isLoginSession(
        withMe({ ...me, account, diver, consent: null, onboarding: 'profile-required' }),
      ),
    ).toBe(true);
  });
});

describe('toStoredProfile', () => {
  it('keeps what the settings show offline, and nothing else of the account', () => {
    const { account: kept, diver: keptDiver } = toStoredProfile(meResponse());
    expect(kept).toEqual({ role: 'diver', email: account.email });
    expect(Object.keys(keptDiver).sort()).toEqual(['firstName', 'id', 'lastName', 'level']);
  });

  it('still reads a profile stored without the name and the email', () => {
    const { lastName: _lastName, ...older } = diver;
    const stored = toStoredProfile({ ...meResponse(), account: { role: 'diver' }, diver: older });
    expect(isSessionMe(stored)).toBe(true);
    expect(stored.diver).not.toHaveProperty('lastName');
  });
});

describe('needsWebOnboarding', () => {
  const complete: SessionMe = meResponse();

  it('is false for a complete profile with the current consent', () => {
    expect(needsWebOnboarding(complete)).toBe(false);
  });

  it.each<[string, Partial<SessionMe>]>([
    ['the profile is required', { onboarding: 'profile-required' }],
    ['the consent is required', { onboarding: 'consent-required' }],
    ['there is no consent', { consent: null }],
    ['the consent is for an older policy', { currentPolicyVersion: '2027-01' }],
  ])('is true when %s', (_case, change) => {
    expect(needsWebOnboarding({ ...complete, ...change })).toBe(true);
  });
});
