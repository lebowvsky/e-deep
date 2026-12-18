// The routes of src/app/, rendered by Expo Router itself. This file stays outside src/app/: every
// file there is a route.
import { renderRouter, screen } from 'expo-router/testing-library';

import type { AppVariant } from '@/shared/config/variant';

let mockVariant: AppVariant = 'development';

jest.mock('@/shared/config/variant', () => ({
  appVariant: () => mockVariant,
}));

// The root layout waits for the device preparation (D57), native code here: done at once.
jest.mock('@/shared/lib/devicePrivacy/prepareDevice', () => ({
  prepareDevice: () => Promise.resolve(),
}));

const APP_ROOT = './src/app';

describe('routes', () => {
  afterEach(() => {
    mockVariant = 'development';
  });

  it('renders the root layout and opens on the sign-in placeholder', async () => {
    await renderRouter(APP_ROOT, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/login');
  });

  // Reaching /login proves that /_dev/intl matched its route (an unknown path would stay on the
  // not-found screen) and that the route refused to render outside development.
  it.each(['preview', 'production'] as const)(
    'refuses the Intl diagnostic in the %s variant',
    async (variant) => {
      mockVariant = variant;
      await renderRouter(APP_ROOT, { initialUrl: '/_dev/intl' });

      expect(screen).toHavePathname('/login');
      expect(screen.queryByText(/identiques au web$/)).not.toBeOnTheScreen();
    },
  );

  it.each(['preview', 'production'] as const)(
    'refuses the database diagnostic in the %s variant',
    async (variant) => {
      mockVariant = variant;
      await renderRouter(APP_ROOT, { initialUrl: '/_dev/db' });

      expect(screen).toHavePathname('/login');
      expect(screen.queryByRole('button', { name: 'Purger' })).not.toBeOnTheScreen();
    },
  );

  it('keeps an unknown path on the not-found screen', async () => {
    await renderRouter(APP_ROOT, { initialUrl: '/_nope/intl' });

    expect(screen).toHavePathname('/_nope/intl');
  });
});
