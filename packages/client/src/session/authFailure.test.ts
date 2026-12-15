import { describe, expect, it } from 'vitest';
import { ApiError, type ApiErrorOptions } from '../http';
import { AuthError, isAuthFailure, toAuthFailure } from './authFailure';

const http = (status: number, options: Omit<ApiErrorOptions, 'status'> = {}) =>
  new ApiError('http', `HTTP ${status}`, { status, ...options });

describe('toAuthFailure', () => {
  it.each([
    [
      http(400, { code: 'validation-failed', fieldErrors: { email: ['invalid'] } }),
      { code: 'validation-failed', fieldErrors: { email: ['invalid'] } },
    ],
    [http(400, { code: 'validation-failed' }), { code: 'validation-failed', fieldErrors: {} }],
    [http(401, { code: 'invalid-credentials' }), { code: 'invalid-credentials' }],
    [http(401), { code: 'unauthenticated' }],
    [http(401, { code: 'session-expired' }), { code: 'unauthenticated' }],
    [http(403, { code: 'registration-closed' }), { code: 'registration-closed' }],
    [http(409, { code: 'email-taken' }), { code: 'email-taken' }],
    [http(409, { code: 'onboarding-complete' }), { code: 'onboarding-complete' }],
    [http(429, { retryAfterS: 30 }), { code: 'too-many-attempts', retryAfterS: 30 }],
    [http(429), { code: 'too-many-attempts', retryAfterS: null }],
  ])('maps %o to %o', (error, failure) => {
    expect(toAuthFailure(error)).toStrictEqual(failure);
  });

  it.each([
    http(400, { code: 'bad-request' }),
    http(403, { code: 'consent-required' }),
    http(409, { code: 'conflict' }),
    http(500),
    new ApiError('network', 'Network error'),
    new ApiError('timeout', 'Timeout'),
  ])('leaves %o to the caller', (error) => {
    expect(toAuthFailure(error)).toBeNull();
  });
});

describe('isAuthFailure', () => {
  it('narrows an AuthError of the code', () => {
    const error: unknown = new AuthError({ code: 'too-many-attempts', retryAfterS: 5 });

    expect(isAuthFailure(error, 'too-many-attempts')).toBe(true);
    expect(isAuthFailure(error, 'unauthenticated')).toBe(false);
  });

  it('refuses anything else', () => {
    expect(isAuthFailure(http(401), 'unauthenticated')).toBe(false);
    expect(isAuthFailure(new Error('x'), 'unauthenticated')).toBe(false);
  });

  it('keeps the cause and says only the code', () => {
    const cause = http(401);
    const error = new AuthError({ code: 'unauthenticated' }, { cause });

    expect(error.cause).toBe(cause);
    expect(error.message).toBe('Authentication refused: unauthenticated.');
  });
});
