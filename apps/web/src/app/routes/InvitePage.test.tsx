import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import {
  ELISE,
  LUCAS,
  MOCK_BUDDIES,
  MOCK_CONNECTIONS,
  MOCK_INVITE_URL,
} from '@/features/connections/mocks/connections';
import { ApiError, type ApiClient } from '@e-deep/client/http';
import { ToastProvider } from '@/shared/ui/Toast';
import { createTestAppRouter } from '@/test/appRouter';
import { createFakeApiClient } from '@e-deep/client/testing';
import { TestProviders } from '@/test/TestProviders';

type Answers = Record<string, () => Promise<unknown>>;

/** `GET` by path; `/buddies` (after a link) reads the lists of the page. */
function getOf(answers: Answers): ApiClient['get'] {
  const all: Answers = {
    connections: () => Promise.resolve(MOCK_CONNECTIONS),
    blocks: () => Promise.resolve({ blocked: [] }),
    buddies: () => Promise.resolve({ buddies: MOCK_BUDDIES }),
    'me/invite-code': () => Promise.resolve({ url: MOCK_INVITE_URL }),
    ...answers,
  };
  return vi.fn((path: string) => {
    const answer = all[path];
    return answer ? answer() : Promise.reject(new Error(`Unexpected GET ${path}`));
  }) as ApiClient['get'];
}

function renderInvite(client: ApiClient) {
  const { router, queryClient, authClient } = createTestAppRouter('/invite/tok');
  render(
    <TestProviders client={client} queryClient={queryClient} authClient={authClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </TestProviders>,
  );
  return { router, queryClient };
}

const preview =
  (connection: string, diver = LUCAS) =>
  () =>
    Promise.resolve({ diver, connection });

describe('/invite/:token', () => {
  it('asks to confirm the connection, with the session in the footer', async () => {
    const get = getOf({ 'invites/tok': preview('none') });
    renderInvite(createFakeApiClient({ get }));

    expect(
      await screen.findByRole('heading', { name: 'Te connecter avec Lucas Bernard ?' }),
    ).toBeTruthy();
    expect(
      screen.getByText('Vous pourrez vous proposer vos plongées. Lucas ne verra pas ton carnet.'),
    ).toBeTruthy();
    expect(screen.getByText('Marine Rousseau')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Annuler' }).getAttribute('href')).toBe('/buddies');
  });

  it('shows one invalid screen for a neutral 404', async () => {
    const get = getOf({
      'invites/tok': () => Promise.reject(new ApiError('http', '404', { status: 404 })),
    });
    renderInvite(createFakeApiClient({ get }));

    expect(
      await screen.findByRole('heading', { name: 'Ce lien d’invitation n’est pas valide' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Aller à mes binômes' })).toBeTruthy();
  });

  it('says to wait after too many attempts', async () => {
    const get = getOf({
      'invites/tok': () =>
        Promise.reject(
          new ApiError('http', '429', { status: 429, code: 'too-many-attempts', retryAfterS: 60 }),
        ),
    });
    renderInvite(createFakeApiClient({ get }));

    expect(await screen.findByRole('heading', { name: 'Trop de tentatives' })).toBeTruthy();
    expect(screen.getByText('Réessaie dans quelques minutes.')).toBeTruthy();
  });

  it('offers a new try after a network error', async () => {
    const answer = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new ApiError('network', 'down'))
      .mockImplementation(preview('none'));
    renderInvite(createFakeApiClient({ get: getOf({ 'invites/tok': answer }) }));

    await userEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));

    expect(
      await screen.findByRole('heading', { name: 'Te connecter avec Lucas Bernard ?' }),
    ).toBeTruthy();
  });

  it('says since when two divers are already connected', async () => {
    const get = getOf({ 'invites/tok': preview('accepted') });
    renderInvite(createFakeApiClient({ get }));

    expect(await screen.findByRole('heading', { name: 'Vous êtes déjà connectés' })).toBeTruthy();
    expect(
      await screen.findByText('Lucas Bernard fait partie de tes connexions depuis mars 2026.'),
    ).toBeTruthy();
  });

  it('confirms, then links the suggested contact and leaves the token out of the cache', async () => {
    const get = getOf({
      'invites/tok': preview('none'),
      buddies: () =>
        Promise.resolve({
          buddies: [
            {
              id: 'b-lb',
              firstName: 'Lucas',
              lastName: 'Bernard',
              linkedDiverId: null,
              diveCount: 24,
            },
          ],
        }),
    });
    const post = vi
      .fn()
      .mockResolvedValue({ ...MOCK_CONNECTIONS.accepted[0], linkedBuddyId: null });
    const put = vi.fn().mockResolvedValue({
      id: 'b-lb',
      firstName: 'Lucas',
      lastName: 'Bernard',
      linkedDiverId: LUCAS.id,
    });
    const { router, queryClient } = renderInvite(createFakeApiClient({ get, post, put }));

    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer la connexion' }));

    const title = await screen.findByRole('heading', { name: 'Vous êtes connectés' });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(
      screen.getAllByRole('status').some((region) => region.textContent === 'Vous êtes connectés'),
    ).toBe(true);
    expect(post).toHaveBeenCalledWith('invites/tok/accept', undefined, expect.any(Function));
    expect(await screen.findByText('24 plongées ensemble')).toBeTruthy();
    expect(screen.getByText('Suggéré')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Associer à ce contact' }));

    expect(put).toHaveBeenCalledWith(
      'buddies/b-lb/link',
      { diverId: LUCAS.id },
      expect.any(Function),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/buddies'));
    await waitFor(() =>
      expect(queryClient.getQueryCache().findAll({ queryKey: ['connections', 'invite'] })).toEqual(
        [],
      ),
    );
  });

  it.each([
    [new ApiError('http', '404', { status: 404 }), 'Ce lien d’invitation n’est pas valide'],
    [
      new ApiError('http', '429', { status: 429, code: 'too-many-attempts', retryAfterS: 60 }),
      'Trop de tentatives',
    ],
  ])('focuses and announces a failed confirmation (%s)', async (error, outcome) => {
    const get = getOf({ 'invites/tok': preview('none') });
    const post = vi.fn().mockRejectedValue(error);
    renderInvite(createFakeApiClient({ get, post }));

    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer la connexion' }));

    const title = await screen.findByRole('heading', { name: outcome });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.getAllByRole('status').some((region) => region.textContent === outcome)).toBe(
      true,
    );
  });

  it('offers to create a contact named after the profile when none has its name', async () => {
    const get = getOf({
      'invites/tok': preview('none', ELISE),
      buddies: () => Promise.resolve({ buddies: [] }),
    });
    const post = vi
      .fn()
      .mockResolvedValueOnce({ ...MOCK_CONNECTIONS.accepted[2] })
      .mockResolvedValueOnce({
        id: 'b-new',
        firstName: 'Élise',
        lastName: 'Marchand',
        linkedDiverId: ELISE.id,
      });
    renderInvite(createFakeApiClient({ get, post }));

    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer la connexion' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Créer un contact « Élise Marchand »' }),
    );

    expect(post).toHaveBeenLastCalledWith(
      'connections/d-em/contact',
      { firstName: 'Élise', lastName: 'Marchand' },
      expect.any(Function),
    );
  });

  it('signs out to sign in with another account, the invitation as next', async () => {
    const get = getOf({ 'invites/tok': preview('none') });
    const { router } = renderInvite(createFakeApiClient({ get }));

    await userEvent.click(await screen.findByRole('button', { name: 'Changer de compte' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(new URLSearchParams(router.state.location.search).get('next')).toBe('/invite/tok');
  });

  it('sends a diver without a session to the login page, the invitation as next', async () => {
    const { createFakeAuthClient } = await import('@/shared/session/mocks/fakeAuthClient');
    const authClient = createFakeAuthClient({ session: null });
    const { router, queryClient } = createTestAppRouter('/invite/tok', { authClient });
    render(
      <TestProviders
        client={createFakeApiClient({})}
        me={null}
        queryClient={queryClient}
        authClient={authClient}
      >
        <RouterProvider router={router} />
      </TestProviders>,
    );

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(new URLSearchParams(router.state.location.search).get('next')).toBe('/invite/tok');
  });
});
