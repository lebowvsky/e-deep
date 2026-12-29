// The routes of src/app/, rendered by Expo Router itself. This file stays outside src/app/: every
// file there is a route.
import { renderRouter, screen } from 'expo-router/testing-library';

import type { AppVariant } from '@/shared/config/variant';
import { installFakeDevice } from '@/features/auth/testing/fakeDevice';
import {
  API_BASE_URL,
  restoreApiBaseUrl,
  setApiBaseUrl,
  DIVER_ID,
  fakeFetch,
  jsonResponse,
  meResponse,
  TOKEN,
} from '@/features/auth/testing/sessionFixtures';

let mockVariant: AppVariant = 'development';

jest.mock('@/shared/lib/mapCache');
jest.mock('@maplibre/maplibre-react-native', (): object =>
  jest.requireActual('@/shared/ui/map/testing/maplibre'),
);
jest.mock('@/shared/config/variant', () => ({
  appVariant: () => mockVariant,
}));

// The root layout waits for the device preparation (D57), native code here: done at once.
jest.mock('@/shared/lib/devicePrivacy/prepareDevice', () => ({
  prepareDevice: () => Promise.resolve(),
}));
// The session reads the device storage (phase 5 modules, faked in memory) and the API (fetch).
jest.mock('@/shared/lib/secureStore/secureStore', () => {
  const actual: typeof import('@/shared/lib/secureStore/secureStore') = jest.requireActual(
    '@/shared/lib/secureStore/secureStore',
  );
  return {
    MalformedSecureValueError: actual.MalformedSecureValueError,
    readToken: jest.fn(),
    writeToken: jest.fn(),
    readDiverId: jest.fn(),
    readDatabaseKey: jest.fn(),
    clearToken: jest.fn(),
    isLocked: jest.fn(),
    writeLock: jest.fn(),
    clearLock: jest.fn(),
  };
});
jest.mock('@/shared/lib/db/database', () => {
  const actual: typeof import('@/shared/lib/db/database') = jest.requireActual(
    '@/shared/lib/db/database',
  );
  return {
    DatabaseKeyMismatchError: actual.DatabaseKeyMismatchError,
    DatabaseNotEncryptedError: actual.DatabaseNotEncryptedError,
    openDiverDatabase: jest.fn(),
  };
});
jest.mock('@/shared/lib/db/purge', () => ({
  closeLocalData: jest.fn(),
  hasLeftoverData: jest.fn(),
  purgeLocalData: jest.fn(),
  switchDiver: jest.fn(),
}));
jest.mock('../modules/device-privacy');

const APP_ROOT = './src/app';

let fetchSpy: jest.SpiedFunction<typeof fetch>;

/** A stored session that `GET /api/me` accepts. */
function signedIn(): void {
  installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
  fetchSpy.mockImplementation(
    fakeFetch({ 'GET me': () => Promise.resolve(jsonResponse(200, meResponse())) }),
  );
}

describe('routes', () => {
  beforeEach(() => {
    setApiBaseUrl(API_BASE_URL);
    fetchSpy = jest.spyOn(globalThis, 'fetch');
    installFakeDevice();
  });

  afterEach(() => {
    mockVariant = 'development';
    fetchSpy.mockRestore();
    restoreApiBaseUrl();
  });

  it('renders the root layout and opens on the sign-in when signed out', async () => {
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

  it('sends a signed-in diver from the sign-in to the app', async () => {
    signedIn();
    await renderRouter(APP_ROOT, { initialUrl: '/login' });

    // The log and the sites, mounted together.
    expect(
      await screen.findAllByRole('header', { name: 'Le téléchargement n’a pas abouti' }),
    ).toHaveLength(2);
    expect(screen).toHavePathname('/dives');
  });

  it('opens the settings tab', async () => {
    signedIn();
    await renderRouter(APP_ROOT, { initialUrl: '/settings' });

    expect(await screen.findByRole('button', { name: 'Se déconnecter' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/settings');
  });

  it('opens the form of a new dive, not the detail of a dive called « new »', async () => {
    signedIn();
    await renderRouter(APP_ROOT, { initialUrl: '/dives/new' });

    expect(
      await screen.findByRole('header', { name: 'Le téléchargement n’a pas abouti' }),
    ).toBeOnTheScreen();
    expect(screen).toHavePathname('/dives/new');
    expect(screen).toHaveSegments(['(app)', 'dives', 'new']);
  });

  it('keeps an unknown path on the not-found screen', async () => {
    await renderRouter(APP_ROOT, { initialUrl: '/_nope/intl' });

    expect(screen).toHavePathname('/_nope/intl');
  });
});
