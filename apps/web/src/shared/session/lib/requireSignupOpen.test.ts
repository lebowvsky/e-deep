import { describe, expect, it } from 'vitest';
import { createTestQueryClient } from '@/test/queryClient';
import { sessionKeys } from '../api/meApi';
import { requireSignupOpen } from './requireSignupOpen';

const at = (url: string) => ({ request: new Request(`http://localhost${url}`) });

const withStatus = (open: boolean | undefined) => {
  const queryClient = createTestQueryClient();
  if (open !== undefined) queryClient.setQueryData(sessionKeys.registration(), { open });
  return requireSignupOpen({ queryClient });
};

describe('requireSignupOpen', () => {
  it('lets the sign-up page show while the cached status says open', () => {
    expect(withStatus(true)(at('/signup'))).toBeNull();
  });

  it('sends a closed sign-up to /login, with the same query', () => {
    const response = withStatus(false)(at('/signup?next=%2Fdives'));

    expect(response?.status).toBe(302);
    expect(response?.headers.get('Location')).toBe('/login?next=%2Fdives');
  });

  it('leaves the decision to the entry loader when nothing is cached yet (first load)', () => {
    expect(withStatus(undefined)(at('/signup'))).toBeNull();
  });
});
