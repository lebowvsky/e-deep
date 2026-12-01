import { handleProblem, normalizeHandle } from './handle';

describe('normalizeHandle', () => {
  it('trims and lowercases', () => {
    expect(normalizeHandle('  Marine_R ')).toBe('marine_r');
  });
});

describe('handleProblem', () => {
  it.each(['abc', 'marine_r', 'diver_2026', 'a'.repeat(30)])('accepts %p', (handle) => {
    expect(handleProblem(handle)).toBeNull();
  });

  it.each(['ab', 'a'.repeat(31), 'marine-r', 'marine r', 'Marine', 'éric', ''])(
    'refuses %p (pattern)',
    (handle) => {
      expect(handleProblem(handle)).toBe('pattern');
    },
  );

  it.each(['admin', 'support', 'edeep', 'e_deep', 'staff'])('refuses %p (reserved)', (handle) => {
    expect(handleProblem(handle)).toBe('reserved');
  });
});
