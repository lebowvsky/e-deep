import { describe, expect, it, vi } from 'vitest';
import { createTestQueryClient } from '@/test/queryClient';
import { sessionKeys } from '../api/meApi';
import { createFakeAuthClient } from '../mocks/fakeAuthClient';
import { ME_FIXTURE } from '../mocks/me';
import { publicEntryLoader } from './publicEntry';

const at = (url: string) => ({ request: new Request(`http://localhost${url}`) });

function entry(options: Parameters<typeof createFakeAuthClient>[0]) {
  const queryClient = createTestQueryClient();
  const authClient = createFakeAuthClient(options);
  return { loader: publicEntryLoader({ queryClient, authClient }), queryClient, authClient };
}

describe('publicEntryLoader', () => {
  it('caches whether the sign-up is open for a visitor, before the first render', async () => {
    const { loader, queryClient } = entry({ session: null, registrationOpen: true });

    expect(await loader(at('/'))).toBeNull();
    expect(queryClient.getQueryData(sessionKeys.registration())).toEqual({ open: true });
  });

  it('lets /signup show while the sign-up is open', async () => {
    const { loader } = entry({ session: null, registrationOpen: true });

    expect(await loader(at('/signup?next=%2Fdives'))).toBeNull();
  });

  it.each(['/signup', '/signup/'])(
    'sends %s to /login while closed, the query kept',
    async (path) => {
      const { loader } = entry({ session: null, registrationOpen: false });

      const response = await loader(at(`${path}?next=%2Fdives`));

      expect(response?.status).toBe(302);
      expect(response?.headers.get('Location')).toBe('/login?next=%2Fdives');
    },
  );

  it('keeps / and /login while closed', async () => {
    const { loader } = entry({ session: null, registrationOpen: false });

    expect(await loader(at('/'))).toBeNull();
    expect(await loader(at('/login'))).toBeNull();
  });

  it('counts an unknown status as closed (API down): /signup goes to /login', async () => {
    const { loader, authClient } = entry({ session: null });
    vi.spyOn(authClient, 'registrationStatus').mockRejectedValue(new Error('network'));

    const response = await loader(at('/signup'));

    expect(response?.headers.get('Location')).toBe('/login');
  });

  it('sends a signed-in diver on, without asking about the sign-up', async () => {
    const { loader, authClient } = entry({ session: ME_FIXTURE });
    const status = vi.spyOn(authClient, 'registrationStatus');

    const response = await loader(at('/signup'));

    expect(response?.headers.get('Location')).toBe('/dashboard');
    expect(status).not.toHaveBeenCalled();
  });
});
