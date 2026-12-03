import { describe, expect, it } from 'vitest';
import { ApiError } from '@/shared/lib/apiClient';
import { isValidHandle, normalizeHandle } from './handle';
import { searchOutcomeOf } from './search';
import { JULIEN } from '../mocks/connections';

const idle = { data: undefined, error: null, isFetching: false };

describe('normalizeHandle', () => {
  it('drops the « @ », the spaces around and the capitals', () => {
    expect(normalizeHandle('  @Julien_K ')).toBe('julien_k');
    expect(isValidHandle('julien_k')).toBe(true);
    expect(isValidHandle('ju')).toBe(false);
    expect(isValidHandle('jul ien')).toBe(false);
  });
});

describe('searchOutcomeOf', () => {
  it('says nothing before a search, then waits for it', () => {
    expect(searchOutcomeOf(null, idle)).toEqual({ kind: 'idle' });
    expect(searchOutcomeOf('julien_k', { ...idle, isFetching: true })).toEqual({
      kind: 'searching',
    });
  });

  it('gives the diver found, or the neutral « none »', () => {
    const result = { diver: JULIEN, connection: 'none' as const };
    expect(searchOutcomeOf('julien_k', { ...idle, data: { results: [result] } })).toEqual({
      kind: 'found',
      result,
    });
    expect(searchOutcomeOf('julien_k', { ...idle, data: { results: [] } })).toEqual({
      kind: 'none',
    });
  });

  it.each([
    [new ApiError('http', '429', { status: 429, code: 'too-many-attempts' }), 'throttled'],
    [
      new ApiError('http', '400', {
        status: 400,
        code: 'validation-failed',
        fieldErrors: { handle: ['pattern'] },
      }),
      'invalid',
    ],
    [new ApiError('network', 'down'), 'error'],
  ])('reads a failure as %s', (error, kind) => {
    expect(searchOutcomeOf('julien_k', { ...idle, error })).toEqual({ kind });
  });
});
