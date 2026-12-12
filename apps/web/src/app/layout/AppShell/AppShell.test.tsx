import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/shared/ui/Toast';
import { createTestAppRouter } from '@/test/appRouter';
import { TestProviders } from '@/test/TestProviders';
import type { NotificationCountResponse } from '@e-deep/shared';
import type { ApiClient } from '@e-deep/client/http';
import { NOTIFICATIONS_COUNT_QUERY_KEY } from '@/shared/notifications/queryKeys';
import { answerWith, createFakeApiClient } from '@e-deep/client/testing';

function renderAt(path: string) {
  const { router, queryClient, authClient } = createTestAppRouter(path);
  // These tests are about the shell: the dashboard stays loading (API call never settles).
  const get = vi.fn(() => new Promise<never>(() => undefined));
  render(
    <TestProviders
      client={createFakeApiClient({ get })}
      queryClient={queryClient}
      authClient={authClient}
    >
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </TestProviders>,
  );
  return router;
}

/** jsdom has no matchMedia: stub it to simulate a ≥ 768px viewport. */
function stubTabletUp() {
  vi.stubGlobal('matchMedia', (query: string): Partial<MediaQueryList> => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe('AppShell — mobile', () => {
  it('redirects / to the dashboard', async () => {
    const router = renderAt('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Tableau de bord' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/dashboard');
  });

  it('opens the drawer, closes it with Esc and gives focus back to the menu button', async () => {
    const user = userEvent.setup();
    renderAt('/dashboard');

    const menuButton = await screen.findByRole('button', { name: 'Ouvrir le menu' });
    expect(menuButton.getAttribute('aria-expanded')).toBe('false');

    await user.click(menuButton);
    const dialog = screen.getByRole('dialog', { name: 'Menu' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(menuButton.getAttribute('aria-expanded')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');

    expect(document.querySelector('main')?.hasAttribute('inert')).toBe(true);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(menuButton);
    expect(document.querySelector('main')?.hasAttribute('inert')).toBe(false);
    expect(document.body.style.overflow).toBe('');
  });

  it('keeps Tab inside the drawer', async () => {
    const user = userEvent.setup();
    renderAt('/dashboard');

    await user.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }));
    const dialog = screen.getByRole('dialog', { name: 'Menu' });
    const logout = within(dialog).getByRole('button', { name: 'Déconnexion' });

    logout.focus();
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('closes the drawer when navigating and marks the current page', async () => {
    const user = userEvent.setup();
    const router = renderAt('/dashboard');

    await user.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }));
    const dialog = screen.getByRole('dialog', { name: 'Menu' });
    const current = within(dialog).getByRole('link', { name: 'Dashboard' });
    expect(current.getAttribute('aria-current')).toBe('page');

    // A page rendered at once (the map page loads its own chunk).
    await user.click(within(dialog).getByRole('link', { name: 'Statistiques' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(router.state.location.pathname).toBe('/stats');
    // Focus moves to the new content and the document title follows.
    expect(document.activeElement).toBe(document.querySelector('main'));
    expect(document.title).toBe('Statistiques · E-Deep');
  });

  it('shows the FAB as a link to a new dive', async () => {
    renderAt('/dashboard');
    const fab = await screen.findByRole('link', { name: 'Nouvelle plongée' });
    expect(fab.getAttribute('href')).toBe('/dives/new');
  });
});

describe('AppShell — FAB', () => {
  it('hides the FAB on a dive detail', async () => {
    renderAt('/dives/d127');
    await screen.findByRole('button', { name: 'Ouvrir le menu' });
    expect(screen.queryByRole('link', { name: 'Nouvelle plongée' })).toBeNull();
  });

  it.each(['/dives/new', '/dives/new?from=d127', '/dives/d127/edit'])(
    'leaves the phone bars to the dive form on %s: no app top bar, no FAB',
    async (path) => {
      renderAt(path);
      // The form's own top bar, shown while the log loads.
      const close = await screen.findByRole('link', { name: 'Annuler' });
      expect(close.getAttribute('href')).toMatch(/^\/dives/);
      expect(screen.queryByRole('button', { name: 'Ouvrir le menu' })).toBeNull();
      expect(screen.queryByRole('link', { name: 'Nouvelle plongée' })).toBeNull();
    },
  );
});

describe('AppShell — tablet and up', () => {
  it('renders the sidebar navigation instead of the top bar', async () => {
    stubTabletUp();
    renderAt('/dashboard');

    const nav = await screen.findByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).getByRole('link', { name: 'Dashboard' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.queryByRole('button', { name: 'Ouvrir le menu' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Nouvelle plongée' })).toBeNull();
  });

  it('toggles the user menu', async () => {
    stubTabletUp();
    const user = userEvent.setup();
    renderAt('/dashboard');

    const toggle = await screen.findByRole('button', { name: 'Menu du compte' });
    await user.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('link', { name: 'Paramètres' }).getAttribute('href')).toBe('/settings');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('link', { name: 'Paramètres' })).toBeNull();
    expect(document.activeElement).toBe(toggle);
  });
});

describe('AppShell — navigation of a section', () => {
  it('marks « Carte » as the location on a site page', async () => {
    stubTabletUp();
    renderAt('/sites/s01');

    const nav = await screen.findByRole('navigation', { name: 'Navigation principale' });
    const map = within(nav).getByRole('link', { name: 'Carte' });
    expect(map.getAttribute('aria-current')).toBe('location');
    expect(
      within(nav).getByRole('link', { name: 'Dashboard' }).getAttribute('aria-current'),
    ).toBeNull();
  });
});

/** The shell with the bell's count served, the page itself loading for ever. */
function renderWithCount(path: string, count: NotificationCountResponse) {
  const { router, queryClient, authClient } = createTestAppRouter(path);
  const get: ApiClient['get'] = (route, guard) =>
    route === 'notifications/count'
      ? answerWith(count, guard)
      : new Promise<never>(() => undefined);
  render(
    <TestProviders
      client={createFakeApiClient({ get })}
      queryClient={queryClient}
      authClient={authClient}
    >
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </TestProviders>,
  );
  return queryClient;
}

describe('AppShell — the bell', () => {
  it.each([
    ['nothing waits', { proposals: 0, connectionRequests: 0 }, 'Notifications', ''],
    ['proposals only', { proposals: 2, connectionRequests: 0 }, 'Notifications, 2 en attente', '2'],
    ['requests only', { proposals: 0, connectionRequests: 1 }, 'Notifications, 1 en attente', '1'],
    ['both, summed', { proposals: 2, connectionRequests: 1 }, 'Notifications, 3 en attente', '3'],
  ])('counts on the phone top bar and in the drawer: %s', async (_, count, name, badge) => {
    const user = userEvent.setup();
    renderWithCount('/dashboard', count);

    const bell = await screen.findByRole('link', { name });
    expect(bell.getAttribute('href')).toBe('/notifications');
    expect(bell.textContent).toBe(badge);
    expect(screen.queryByRole('link', { name: /nouvelles notifications/ })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Ouvrir le menu' }));
    const entry = within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('link', { name });
    expect(entry.textContent).toBe(`Notifications${badge}`);
  });

  it('counts on the sidebar entry « Notifications »', async () => {
    stubTabletUp();
    renderWithCount('/dashboard', { proposals: 1, connectionRequests: 1 });

    const nav = await screen.findByRole('navigation', { name: 'Navigation principale' });
    const entry = await within(nav).findByRole('link', { name: 'Notifications, 2 en attente' });
    expect(entry.getAttribute('href')).toBe('/notifications');
    expect(entry.textContent).toBe('Notifications2');
  });

  it('announces the count only when it changes, not when first read', async () => {
    const queryClient = renderWithCount('/dashboard', { proposals: 2, connectionRequests: 0 });
    await screen.findByRole('link', { name: 'Notifications, 2 en attente' });
    expect(screen.queryByText(/notifications? en attente$/)).toBeNull();

    act(() => {
      queryClient.setQueryData(NOTIFICATIONS_COUNT_QUERY_KEY, {
        proposals: 2,
        connectionRequests: 1,
      });
    });
    const announced = await screen.findByText('3 notifications en attente');
    expect(announced.getAttribute('role')).toBe('status');

    // The same count read again says nothing new.
    act(() => {
      queryClient.setQueryData(NOTIFICATIONS_COUNT_QUERY_KEY, {
        proposals: 1,
        connectionRequests: 2,
      });
    });
    expect(screen.getByText('3 notifications en attente')).toBe(announced);

    act(() => {
      queryClient.setQueryData(NOTIFICATIONS_COUNT_QUERY_KEY, {
        proposals: 0,
        connectionRequests: 0,
      });
    });
    expect(await screen.findByText('Aucune notification en attente')).toBeTruthy();
  });
});
