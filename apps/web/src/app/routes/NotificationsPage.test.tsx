import type { NotificationCountResponse, ShareSummary } from '@e-deep/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOCK_SHARES } from '@/features/shares/mocks/shares';
import { ApiError, type ApiClient } from '@e-deep/client/http';
import { createMemorySitesRepository } from '@/shared/sites/mocks/memorySitesRepository';
import { MOCK_SITES } from '@/shared/sites/mocks/sites';
import { ToastProvider } from '@/shared/ui/Toast';
import { createTestAppRouter } from '@/test/appRouter';
import { answerWith, createFakeApiClient } from '@e-deep/client/testing';
import { TestProviders } from '@/test/TestProviders';

/**
 * Noon, local time: « il y a 2 h » and « hier » hold whatever the hour the tests run at (at 01:00,
 * two hours ago is yesterday). Only `Date` is faked: the timers stay real for the queries.
 */
const NOW = new Date(2026, 3, 15, 12, 0);
const HOUR_MS = 3_600_000;
const HOURS_AGO: Record<string, number> = { 'sh-lb': 2, 'sh-em': 26 };

/** `MOCK_SHARES` sent at fixed times before `NOW`, not before the import of the module. */
const SHARES: ShareSummary[] = MOCK_SHARES.map((share) => {
  const hoursAgo = HOURS_AGO[share.id];
  if (hoursAgo === undefined) throw new Error(`No sending time for the share ${share.id}`);
  return { ...share, createdAt: new Date(NOW.getTime() - hoursAgo * HOUR_MS).toISOString() };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
});

interface Served {
  shares?: () => Promise<{ shares: ShareSummary[] }>;
  count?: NotificationCountResponse;
}

function renderNotifications(
  { shares = () => Promise.resolve({ shares: SHARES }), count }: Served = {},
  methods: Partial<ApiClient> = {},
) {
  const { router, queryClient, authClient } = createTestAppRouter('/notifications');
  const counted = count ?? { proposals: SHARES.length, connectionRequests: 1 };
  const gets: string[] = [];
  const get: ApiClient['get'] = (path, guard) => {
    gets.push(path);
    if (path === 'shares') return shares().then((body) => answerWith(body, guard));
    if (path === 'notifications/count') return answerWith(counted, guard);
    return Promise.reject(new Error(`Unexpected GET ${path}`));
  };
  render(
    <TestProviders
      client={createFakeApiClient({ get, ...methods })}
      // The Revellata is one of mine; the Grand Congloué is not.
      sitesRepository={createMemorySitesRepository({ sites: [MOCK_SITES.revellata] })}
      queryClient={queryClient}
      authClient={authClient}
    >
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </TestProviders>,
  );
  return { router, gets };
}

const card = (name: RegExp) => screen.getByRole('article', { name });

describe('/notifications', () => {
  it('lists the proposals, the banner of the requests, and the sum in the overline', async () => {
    const { gets } = renderNotifications();

    expect(await screen.findByRole('heading', { level: 1, name: 'Notifications' })).toBeTruthy();
    expect(await screen.findByText('Notifications · 3 en attente')).toBeTruthy();
    expect(screen.getByText('1 demande de connexion').parentElement?.textContent).toBe(
      '1 demande de connexion t’attend',
    );
    expect(screen.getByRole('link', { name: 'Binômes' }).getAttribute('href')).toBe('/buddies');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Propositions de plongée · 2' }),
    ).toBeTruthy();

    const lucas = card(/^Lucas Bernard t’a ajouté à sa palanquée/);
    expect(within(lucas).getByText('sam. 11 avr. 2026 · 09:40')).toBeTruthy();
    expect(within(lucas).getByText('Bateau · Mer calme · Calvi Plongée')).toBeTruthy();
    expect(within(lucas).getByText('Lucas Bernard, Thao Nguyen et toi')).toBeTruthy();
    expect(within(lucas).getByText('il y a 2 h')).toBeTruthy();
    expect(
      within(lucas).getByRole('link', { name: 'Ajouter à mon carnet' }).getAttribute('href'),
    ).toBe('/dives/new?share=sh-lb');

    const elise = card(/^Élise Marchand/);
    expect(within(elise).getByText('hier')).toBeTruthy();
    // My sites are read: only the unknown one is tagged.
    expect(await within(elise).findByText('Nouveau site pour toi')).toBeTruthy();
    expect(within(lucas).queryByText('Nouveau site pour toi')).toBeNull();
    // The tag reads the sites alone, not the dive log.
    expect(gets).not.toContain('dives');
  });

  it('says « t’attendent » for several requests, and hides the banner at 0', async () => {
    renderNotifications({ count: { proposals: 2, connectionRequests: 3 } });
    expect(await screen.findByText('3 demandes de connexion')).toBeTruthy();
    expect(screen.getByText(/t’attendent/)).toBeTruthy();
  });

  it('shows no banner without request', async () => {
    renderNotifications({ count: { proposals: 2, connectionRequests: 0 } });
    expect(await screen.findByText('Notifications · 2 en attente')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Binômes' })).toBeNull();
  });

  it('shows the empty state, with the banner when requests wait', async () => {
    renderNotifications({
      shares: () => Promise.resolve({ shares: [] }),
      count: { proposals: 0, connectionRequests: 1 },
    });
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Aucune proposition en attente' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Gérer mes binômes' }).getAttribute('href')).toBe(
      '/buddies',
    );
    expect(await screen.findByRole('link', { name: 'Binômes' })).toBeTruthy();
  });

  it('shows the empty state alone when nothing waits', async () => {
    renderNotifications({
      shares: () => Promise.resolve({ shares: [] }),
      count: { proposals: 0, connectionRequests: 0 },
    });
    expect(await screen.findByText('Aucune proposition en attente')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Binômes' })).toBeNull();
  });

  it('shows two skeletons while loading, and says so', async () => {
    renderNotifications({ shares: () => new Promise(() => undefined) });
    expect((await screen.findByText('Chargement de tes notifications')).getAttribute('role')).toBe(
      'status',
    );
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('offers a retry when the proposals cannot be read', async () => {
    let fail = true;
    renderNotifications({
      shares: () =>
        fail
          ? Promise.reject(new ApiError('network', 'down'))
          : Promise.resolve({ shares: SHARES }),
    });
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Tes notifications n’ont pas pu être chargées.')).toBeTruthy();

    fail = false;
    await userEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Propositions de plongée · 2')).toBeTruthy();
  });

  it('ignores a proposal after the confirmation, then focuses the next card', async () => {
    const user = userEvent.setup();
    let shares = SHARES;
    const postNoContent = vi.fn(() => {
      shares = SHARES.slice(1);
      return Promise.resolve();
    });
    renderNotifications({ shares: () => Promise.resolve({ shares }) }, { postNoContent });

    const lucas = await screen.findByRole('article', { name: /^Lucas Bernard/ });
    await user.click(within(lucas).getByRole('button', { name: 'Ignorer' }));
    const dialog = screen.getByRole('alertdialog', {
      name: 'Ignorer la proposition de Lucas Bernard ?',
    });
    expect(
      within(dialog).getByText(
        'La plongée du 11 avril à Pointe de la Revellata disparaîtra de tes notifications. Cette personne n’en est pas informée.',
      ),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Ignorer' }));

    expect(postNoContent).toHaveBeenCalledWith('shares/sh-lb/decline');
    await waitFor(() => expect(document.activeElement?.id).toBe('share-sh-em'));
    expect(screen.queryByRole('article', { name: /^Lucas Bernard/ })).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(await screen.findByText('Proposition ignorée')).toBeTruthy();
  });

  it('focuses the title once the last proposal is ignored', async () => {
    const user = userEvent.setup();
    const [only] = SHARES;
    if (!only) throw new Error('Missing mocked proposal');
    let shares = [only];
    const postNoContent = vi.fn(() => {
      shares = [];
      return Promise.resolve();
    });
    renderNotifications({ shares: () => Promise.resolve({ shares }) }, { postNoContent });

    await user.click(await screen.findByRole('button', { name: 'Ignorer' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Ignorer' }),
    );

    await waitFor(() => expect(document.activeElement?.id).toBe('notifications-title'));
    expect(await screen.findByText('Aucune proposition en attente')).toBeTruthy();
  });

  it('refreshes the list when the proposal was accepted meanwhile (409)', async () => {
    const user = userEvent.setup();
    let shares = SHARES;
    const postNoContent = vi.fn(() => {
      // Added to the log from another tab: gone from the inbox.
      shares = SHARES.slice(1);
      return Promise.reject(
        new ApiError('http', 'HTTP 409', { status: 409, code: 'share-unavailable' }),
      );
    });
    const { gets } = renderNotifications(
      { shares: () => Promise.resolve({ shares }) },
      { postNoContent },
    );

    const lucas = await screen.findByRole('article', { name: /^Lucas Bernard/ });
    await user.click(within(lucas).getByRole('button', { name: 'Ignorer' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Ignorer' }),
    );

    expect(await screen.findByText('Cette proposition n’est plus disponible.')).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole('article', { name: /^Lucas Bernard/ })).toBeNull(),
    );
    expect(gets.filter((path) => path === 'shares')).toHaveLength(2);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
