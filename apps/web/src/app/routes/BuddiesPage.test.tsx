import type { MeResponse } from '@e-deep/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import {
  MOCK_BLOCKED,
  MOCK_BUDDIES,
  MOCK_CONNECTIONS,
  MOCK_INVITE_URL,
} from '@/features/connections/mocks/connections';
import { ApiError, type ApiClient } from '@e-deep/client/http';
import { ME_FIXTURE } from '@/shared/session/mocks/me';
import { ToastProvider } from '@/shared/ui/Toast';
import { createTestAppRouter } from '@/test/appRouter';
import { createFakeApiClient } from '@e-deep/client/testing';
import { TestProviders } from '@/test/TestProviders';

type Answers = Record<string, () => Promise<unknown>>;

function getOf(answers: Answers = {}): ApiClient['get'] {
  const all: Answers = {
    connections: () => Promise.resolve(MOCK_CONNECTIONS),
    blocks: () => Promise.resolve({ blocked: MOCK_BLOCKED }),
    buddies: () => Promise.resolve({ buddies: MOCK_BUDDIES }),
    'me/invite-code': () => Promise.resolve({ url: MOCK_INVITE_URL }),
    ...answers,
  };
  return vi.fn((path: string) => {
    const answer = all[path];
    return answer ? answer() : Promise.reject(new Error(`Unexpected GET ${path}`));
  }) as ApiClient['get'];
}

const ME_WITH_HANDLE: MeResponse = {
  ...ME_FIXTURE,
  diver: { ...ME_FIXTURE.diver, handle: 'marine_rsu' },
};

function renderBuddies(methods: Partial<ApiClient> = {}, me: MeResponse = ME_WITH_HANDLE) {
  const { router, queryClient, authClient } = createTestAppRouter('/buddies');
  queryClient.setQueryData(['session', 'me'], me);
  render(
    <TestProviders
      client={createFakeApiClient({ get: getOf(), ...methods })}
      me={me}
      queryClient={queryClient}
      authClient={authClient}
    >
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </TestProviders>,
  );
  return { router, queryClient };
}

const card = (name: string) => screen.getByRole('region', { name: new RegExp(`^${name}`) });

describe('/buddies', () => {
  it('lists the requests, the connections with their contact, the blocks, and draws the QR', async () => {
    renderBuddies();

    expect(await screen.findByRole('heading', { name: 'Binômes', level: 1 })).toBeTruthy();
    const received = await screen.findByRole('region', { name: /^Demandes reçues/ });
    expect(within(received).getByText('Rémi Pascal')).toBeTruthy();
    expect(within(received).getByText(/^Via ton pseudo · /)).toBeTruthy();

    const connections = card('Mes connexions');
    expect(within(connections).getAllByText('E-Deep')).toHaveLength(3);
    expect(
      await within(connections).findByText('Lucas Bernard', { selector: 'span span' }),
    ).toBeTruthy();
    expect(within(connections).getByText('Non associé')).toBeTruthy();
    expect(
      within(connections).getByRole('button', { name: 'Actions pour Élise Marchand' }),
    ).toBeTruthy();

    expect(within(card('Demandes envoyées')).getByText(/^En attente · envoyée le /)).toBeTruthy();
    const blocked = screen.getByRole('button', { name: /Plongeurs bloqués/ });
    expect(blocked.getAttribute('aria-expanded')).toBe('false');

    expect(await screen.findAllByRole('img', { name: 'QR code de ton invitation' })).toHaveLength(
      1,
    );
  });

  it('reads the cards in the order they are shown below 1280px, « Plongeurs bloqués » last', async () => {
    renderBuddies();

    const blocked = await screen.findByRole('button', { name: /Plongeurs bloqués/ });
    const handle = await screen.findByRole('region', { name: 'Mon pseudo' });
    const sent = card('Demandes envoyées');
    expect(sent.compareDocumentPosition(handle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(handle.compareDocumentPosition(blocked) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('refuses a request: the row leaves, the focus goes to « Mes connexions », a toast says so', async () => {
    const remove = vi.fn(() => Promise.resolve());
    renderBuddies({ delete: remove });

    await userEvent.click(await screen.findByRole('button', { name: 'Refuser' }));

    expect(remove).toHaveBeenCalledWith('connections/d-rp');
    await waitFor(() => expect(document.activeElement?.id).toBe('buddies-connections-title'));
    expect(await screen.findByText('Demande refusée')).toBeTruthy();
  });

  it('blocks a connection after the confirmation, then focuses the row before it', async () => {
    const postNoContent = vi.fn(() => Promise.resolve());
    renderBuddies({ postNoContent });

    await userEvent.click(
      await screen.findByRole('button', { name: 'Actions pour Élise Marchand' }),
    );
    await userEvent.click(screen.getByRole('menuitem', { name: 'Bloquer' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Bloquer Élise Marchand ?' });
    expect(
      within(dialog).getByText(
        'Cette personne n’en est pas informée. Tu peux la débloquer plus tard.',
      ),
    ).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Bloquer' }));

    expect(postNoContent).toHaveBeenCalledWith('blocks', { diverId: 'd-em' });
    await waitFor(() => expect(document.activeElement?.id).toBe('buddies-row-d-tn'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('offers no contact to create while the contacts are unknown, and reads them again', async () => {
    let fail = true;
    const get = getOf({
      buddies: () =>
        fail
          ? Promise.reject(new ApiError('http', 'down', { status: 500 }))
          : Promise.resolve({ buddies: MOCK_BUDDIES }),
    });
    renderBuddies({ get });

    await userEvent.click(await screen.findByRole('button', { name: 'Associer à un contact' }));
    const sheet = screen.getByRole('dialog', { name: 'Associer Élise Marchand à un contact' });
    expect(await within(sheet).findByText('Tes contacts n’ont pas pu être chargés.')).toBeTruthy();
    expect(within(sheet).queryByRole('button', { name: /Créer un contact/ })).toBeNull();

    fail = false;
    await userEvent.click(within(sheet).getByRole('button', { name: 'Réessayer' }));
    expect(await within(sheet).findByRole('combobox')).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: /Créer un contact/ })).toBeTruthy();
  });

  it('links a connection to the suggested contact', async () => {
    const put = vi.fn().mockResolvedValue({
      id: 'b-em',
      firstName: 'Elise',
      lastName: 'Marchand',
      linkedDiverId: 'd-em',
    });
    renderBuddies({ put });

    await userEvent.click(await screen.findByRole('button', { name: 'Associer à un contact' }));
    const sheet = screen.getByRole('dialog', { name: 'Associer Élise Marchand à un contact' });
    await userEvent.click(within(sheet).getByRole('combobox'));
    const suggested = within(sheet).getByRole('option', { name: /Elise Marchand/ });
    expect(within(suggested).getByText('Suggéré')).toBeTruthy();
    expect(
      within(sheet)
        .getByRole('option', { name: /Lucas Bernard/ })
        .getAttribute('aria-disabled'),
    ).toBe('true');
    await userEvent.click(suggested);

    expect(put).toHaveBeenCalledWith(
      'buddies/b-em/link',
      { diverId: 'd-em' },
      expect.any(Function),
    );
    expect(await screen.findByText('Contact associé')).toBeTruthy();
  });

  it('keeps the focus on the request once sent', async () => {
    const get = getOf({
      'divers/search?handle=julien_k': () =>
        Promise.resolve({
          results: [
            {
              diver: { id: 'd-jk', firstName: 'Julien', lastName: 'Kervella', avatarUrl: null },
              connection: 'none',
            },
          ],
        }),
    });
    const post = vi.fn().mockResolvedValue(MOCK_CONNECTIONS.sent[0]);
    renderBuddies({ get, post });
    const search = await screen.findByRole('region', { name: 'Ajouter par pseudo' });

    await userEvent.type(
      within(search).getByRole('textbox', { name: 'Pseudo à rechercher' }),
      'julien_k{Enter}',
    );
    await userEvent.click(
      await within(search).findByRole('button', { name: 'Envoyer une demande' }),
    );

    const sent = await within(search).findByRole('button', { name: 'Demande envoyée' });
    expect(sent.getAttribute('aria-disabled')).toBe('true');
    expect(sent.hasAttribute('disabled')).toBe(false);
    expect(document.activeElement).toBe(sent);
  });

  it('searches an exact pseudo: refused format, neutral « none », limit of pending requests', async () => {
    const get = getOf({
      'divers/search?handle=nobody': () => Promise.resolve({ results: [] }),
      'divers/search?handle=julien_k': () =>
        Promise.resolve({
          results: [
            {
              diver: { id: 'd-jk', firstName: 'Julien', lastName: 'Kervella', avatarUrl: null },
              connection: 'none',
            },
          ],
        }),
    });
    const post = vi
      .fn()
      .mockRejectedValue(
        new ApiError('http', '409', { status: 409, code: 'too-many-pending-requests' }),
      );
    renderBuddies({ get, post });
    const search = await screen.findByRole('region', { name: 'Ajouter par pseudo' });
    const field = within(search).getByRole('textbox', { name: 'Pseudo à rechercher' });

    await userEvent.type(field, 'ju{Enter}');
    expect(within(search).getByText(/^Pseudo invalide/)).toBeTruthy();

    await userEvent.clear(field);
    await userEvent.type(field, '@Nobody{Enter}');
    expect(
      await within(search).findByText('Aucun plongeur trouvable avec ce pseudo.'),
    ).toBeTruthy();

    await userEvent.clear(field);
    await userEvent.type(field, 'julien_k{Enter}');
    const status = within(search).getByRole('status');
    await userEvent.click(
      await within(status).findByRole('button', { name: 'Envoyer une demande' }),
    );
    expect(post).toHaveBeenCalledWith(
      'connections/requests',
      { diverId: 'd-jk' },
      expect.any(Function),
    );
    expect(
      await within(status).findByText(
        'Tu as déjà 20 demandes en attente. Annule-en avant d’en envoyer une autre.',
      ),
    ).toBeTruthy();
  });

  it('keeps « Me rendre trouvable » out of reach without a pseudo, and says a taken pseudo', async () => {
    const put = vi
      .fn()
      .mockRejectedValue(new ApiError('http', '409', { status: 409, code: 'handle-taken' }));
    renderBuddies({ put }, ME_FIXTURE);
    const settings = await screen.findByRole('region', { name: 'Mon pseudo' });
    const toggle = within(settings).getByRole('switch', { name: 'Me rendre trouvable' });
    expect((toggle as HTMLButtonElement).disabled).toBe(true);

    await userEvent.type(within(settings).getByRole('textbox', { name: 'Pseudo' }), 'lucas_b');
    await userEvent.click(within(settings).getByRole('button', { name: 'Enregistrer' }));

    expect(put).toHaveBeenCalledWith(
      'me/handle',
      { handle: 'lucas_b', discoverable: false },
      expect.any(Function),
    );
    expect(await within(settings).findByText('Ce pseudo est déjà pris.')).toBeTruthy();
  });

  it('unfolds the blocked divers and unblocks one', async () => {
    const remove = vi.fn(() => Promise.resolve());
    renderBuddies({ delete: remove });

    const toggle = await screen.findByRole('button', { name: /Plongeurs bloqués/ });
    await userEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: 'Débloquer' }));

    expect(remove).toHaveBeenCalledWith('blocks/d-xx');
    expect(await screen.findByText('Blocage levé')).toBeTruthy();
  });

  it('shows the « Binômes » group of the navigation, without a count', async () => {
    // A tablet or wider: the sidebar (jsdom has no `matchMedia`).
    vi.stubGlobal('matchMedia', (query: string): Partial<MediaQueryList> => ({
      matches: query.includes('min-width'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    renderBuddies();

    const nav = await screen.findByRole('navigation', { name: 'Navigation principale' });
    const current = within(nav).getByRole('link', { name: 'Binômes' });
    expect(current.getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: 'Notifications' }).getAttribute('href')).toBe(
      '/notifications',
    );
  });

  it('copies the invitation link', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderBuddies();

    await userEvent.click(await screen.findByRole('button', { name: 'Copier le lien' }));

    expect(writeText).toHaveBeenCalledWith(MOCK_INVITE_URL);
    expect(await screen.findByText('Lien copié')).toBeTruthy();
  });

  it('says when the lists could not be read, and reads them again', async () => {
    const answer = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new ApiError('network', 'down'))
      .mockResolvedValue(MOCK_CONNECTIONS);
    renderBuddies({ get: getOf({ connections: answer }) });

    await userEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByText('Rémi Pascal')).toBeTruthy();
  });
});
