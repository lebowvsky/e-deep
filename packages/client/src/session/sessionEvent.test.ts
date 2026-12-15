import { describe, expect, it } from 'vitest';
import { ApiError, type ApiErrorOptions } from '../http';
import { AuthError } from './authFailure';
import { sessionEventOf } from './sessionEvent';

const http = (status: number, options: Omit<ApiErrorOptions, 'status'> = {}) =>
  new ApiError('http', `HTTP ${status}`, { status, ...options });

describe('sessionEventOf', () => {
  it.each([
    [new AuthError({ code: 'unauthenticated' }), 'unauthenticated'],
    [http(401), 'unauthenticated'],
    [http(401, { code: 'session-expired' }), 'unauthenticated'],
    [http(403, { code: 'onboarding-required' }), 'profile-required'],
    [http(403, { code: 'consent-required' }), 'consent-required'],
  ])('reads %o as %s', (error, event) => {
    expect(sessionEventOf(error)).toBe(event);
  });

  it.each([
    ['a wrong password', http(401, { code: 'invalid-credentials' })],
    ['another refusal of an auth call', new AuthError({ code: 'invalid-credentials' })],
    ['a 403 for a role', http(403, { code: 'forbidden' })],
    ['a 404', http(404)],
    ['a network failure', new ApiError('network', 'Network error')],
    ['a bug', new TypeError('x')],
    ['nothing', undefined],
  ])('says nothing of %s', (_label, error) => {
    expect(sessionEventOf(error)).toBeNull();
  });
});
