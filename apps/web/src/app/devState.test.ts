import { describe, expect, it } from 'vitest';
import { devAuthOptions } from './devState';

describe('dev ?state= forcing', () => {
  it('starts guest without a session, the sign-up closed as in the beta', async () => {
    expect(await devAuthOptions('guest')).toEqual({ session: null, registrationOpen: false });
  });

  it('starts guest-signup without a session, the sign-up open', async () => {
    const options = await devAuthOptions('guest-signup');
    expect(options).toEqual({ session: null });
    expect(options.registrationOpen).toBeUndefined(); // the fake's default: open
  });

  it('starts guest-throttled without a session, every login refused', async () => {
    expect(await devAuthOptions('guest-throttled')).toEqual({
      session: null,
      maxFailedLogins: 0,
      registrationOpen: false,
    });
  });

  it('starts the onboarding states with a profile to complete', async () => {
    expect((await devAuthOptions('profile-required')).session?.onboarding).toBe('profile-required');
    expect(await devAuthOptions('profile-required-levels-error')).toMatchObject({
      levelsAvailable: false,
    });
    expect((await devAuthOptions('consent-required')).session?.onboarding).toBe('consent-required');
  });

  it('keeps the app states signed in', async () => {
    expect(await devAuthOptions('ready')).toEqual({});
  });
});
