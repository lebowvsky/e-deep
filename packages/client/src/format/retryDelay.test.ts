import { describe, expect, it } from 'vitest';
import { formatRetryDelay } from './retryDelay';

describe('formatRetryDelay', () => {
  it('rounds the wait up to the minute, in seconds under a minute', () => {
    expect(formatRetryDelay(45)).toBe('45 s');
    expect(formatRetryDelay(60)).toBe('1 min');
    expect(formatRetryDelay(61)).toBe('2 min');
  });
});
