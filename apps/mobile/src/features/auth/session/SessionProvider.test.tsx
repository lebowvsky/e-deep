// The session at launch and at sign-out, rendered by Expo Router; the API is a fake `fetch`, the
// device storage the mocked phase 5 modules (fakeDevice).
import { ApiError } from '@e-deep/client/http';
import { syncEvent, syncParticipation, syncSite } from '@e-deep/client/testing';
import type { MeResponse, SyncPullResponse } from '@e-deep/shared';
import { act, render, userEvent, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter, screen } from 'expo-router/testing-library';
import { Alert, AppState, Text, type AppStateStatus } from 'react-native';

import { openDiverDatabase } from '@/shared/lib/db/database';
import { DatabasePurgeError, purgeLocalData } from '@/shared/lib/db/purge';
import { writeLock } from '@/shared/lib/secureStore/secureStore';
import { ConnectionClosingError, endTransactions } from '@/shared/lib/db/transaction';

import { toStoredProfile } from '../api/sessionMe';
import { installFakeDevice, type FakeDevice } from '../testing/fakeDevice';
import {
  API_BASE_URL,
  restoreApiBaseUrl,
  setApiBaseUrl,
  DIVER_ID,
  EMAIL,
  fakeFetch,
  jsonResponse,
  loginResponse,
  meResponse,
  OTHER_DIVER_ID,
  PASSWORD,
  TOKEN,
  type FakeRoutes,
} from '../testing/sessionFixtures';
import { SessionProvider, useSession, WritesPausedError, type Session } from './SessionProvider';
import { SignOutError } from './sessionService';

jest.mock('@/shared/lib/mapCache');
jest.mock('@maplibre/maplibre-react-native', (): object =>
  jest.requireActual('@/shared/ui/map/testing/maplibre'),
);
jest.mock('@/shared/config/variant', () => ({ appVariant: () => 'production' }));
jest.mock('@/shared/lib/devicePrivacy/prepareDevice', () => ({
  prepareDevice: () => Promise.resolve(),
}));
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
jest.mock('@/shared/lib/db/purge', () => {
  const actual: typeof import('@/shared/lib/db/purge') =
    jest.requireActual('@/shared/lib/db/purge');
  return {
    DatabasePurgeError: actual.DatabasePurgeError,
    closeLocalData: jest.fn(),
    hasLeftoverData: jest.fn(),
    purgeLocalData: jest.fn(),
    switchDiver: jest.fn(),
  };
});
jest.mock('../../../../modules/device-privacy');

const APP_ROOT = './src/app';
const UNREADABLE = 'Les données de l’app sur cet appareil sont illisibles.';
const LOSS =
  'Se déconnecter efface les données de cet appareil, y compris les modifications pas encore synchronisées. Le reste est sur ton compte.';
const SIGN_OUT_FAILED = 'La déconnexion n’a pas abouti. Réessaie.';
const FINISH_ON_THE_WEB = 'Termine la création de ton compte sur le web';
const POLICY_CHANGED = 'Notre politique a changé';
const consentRequired = (change: Partial<MeResponse> = {}) =>
  meResponse({ onboarding: 'consent-required', ...change });

let device: FakeDevice;
let fetchSpy: jest.SpiedFunction<typeof fetch>;
let alertSpy: jest.SpiedFunction<typeof Alert.alert>;

// The app going to the background and back, for every mounted listener.
const appStateListeners = new Set<(state: AppStateStatus) => void>();
const changeAppState = (state: AppStateStatus) => {
  for (const listener of appStateListeners) listener(state);
};

const answer = (routes: FakeRoutes) => fetchSpy.mockImplementation(fakeFetch(routes));
const respond = (status: number, body?: unknown) => () =>
  Promise.resolve(jsonResponse(status, body));

// The line of the log: the settings, mounted under their own tab, say « À jour » too.
const LOG_UP_TO_DATE = /^À jour, .*, voir le détail de la synchronisation$/;
const findLogUpToDate = () => screen.findByRole('button', { name: LOG_UP_TO_DATE });

/** Presses « Se déconnecter » in the settings, then in the system alert it opens. */
async function signOutFromSettings(name = 'Se déconnecter'): Promise<void> {
  await userEvent.setup().press(await screen.findByRole('button', { name }));
  const buttons = alertSpy.mock.lastCall?.[2];
  await act(() => {
    buttons?.find(({ style }) => style === 'destructive')?.onPress?.();
  });
}

/** Writes `count` local changes to the diver's database, open or kept by an expired session. */
async function seedUnsynced(count: number): Promise<void> {
  const connection = await openDiverDatabase(DIVER_ID);
  for (let index = 0; index < count; index += 1) {
    await connection.runAsync(
      'INSERT INTO outbox (id_key, change, sent, delete_after_creation) VALUES (?, ?, 0, 0)',
      [`dive-${index}`, '{}'],
    );
  }
}

const EXPIRED = 'Ta session a expiré';
const otherDiver = () => meResponse({ diver: { ...meResponse().diver, id: OTHER_DIVER_ID } });

const fetchedPaths = () => fetchSpy.mock.calls.map(([url]) => url);

beforeEach(() => {
  jest.clearAllMocks();
  setApiBaseUrl(API_BASE_URL);
  fetchSpy = jest.spyOn(globalThis, 'fetch');
  device = installFakeDevice();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appStateListeners.add(listener);
    return { remove: () => appStateListeners.delete(listener) };
  });
});

afterEach(() => {
  fetchSpy.mockRestore();
  restoreApiBaseUrl();
});

describe('session at launch', () => {
  it('opens on the sign-in without a token, with no request', async () => {
    await renderRouter(APP_ROOT, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/login');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('opens on the app with a token the API recognizes', async () => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
    answer({ 'GET me': respond(200, meResponse()) });

    await renderRouter(APP_ROOT, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Session' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/dives');
    expect(screen.queryByText(FINISH_ON_THE_WEB)).not.toBeOnTheScreen();
  });

  it('leaves the sign-in for the app when a session is restored', async () => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
    answer({ 'GET me': respond(200, meResponse()) });

    await renderRouter(APP_ROOT, { initialUrl: '/login' });

    expect(await screen.findByRole('header', { name: 'Session' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/dives');
  });

  it('opens on the sign-in, the data kept, when the API refuses the token', async () => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
    answer({ 'GET me': respond(401, { code: 'unauthenticated' }) });

    await renderRouter(APP_ROOT, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/login');
    expect(screen.getByText(EXPIRED)).toBeOnTheScreen();
    expect(purgeLocalData).not.toHaveBeenCalled();
    expect(device).toEqual({ token: null, diverId: DIVER_ID, dbKey: false, isLocked: true });
  });

  it('keeps the token and offers a retry when the API cannot be reached', async () => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
    answer({});
    const user = userEvent.setup();

    await renderRouter(APP_ROOT, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Connexion impossible' })).toBeOnTheScreen();
    expect(device.token).toBe(TOKEN);

    answer({ 'GET me': respond(200, meResponse()) });
    await user.press(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByRole('header', { name: 'Session' })).toBeOnTheScreen();
  });

  it('sends the sign-in to the unavailable screen when the API cannot be reached', async () => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
    answer({});

    await renderRouter(APP_ROOT, { initialUrl: '/login' });

    expect(await screen.findByRole('header', { name: 'Connexion impossible' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
  });

  it.each(['/', '/login'])(
    'offers a retry and the sign-out when the device storage fails (opened on %s)',
    async (initialUrl) => {
      device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
      answer({ 'GET me': respond(200, meResponse()) });
      jest
        .mocked(openDiverDatabase)
        .mockRejectedValueOnce(new Error('Error code 5: database is locked'));
      const user = userEvent.setup();

      await renderRouter(APP_ROOT, { initialUrl });

      expect(await screen.findByRole('header', { name: 'Données illisibles' })).toBeOnTheScreen();
      expect(screen.getByText(UNREADABLE)).toBeOnTheScreen();
      expect(screen).toHavePathname('/');
      expect(screen.getByRole('button', { name: 'Se déconnecter' })).toHaveProp(
        'accessibilityHint',
        LOSS,
      );
      expect(screen.getByText(LOSS)).toBeOnTheScreen();
      expect(device.token).toBe(TOKEN);
      expect(purgeLocalData).not.toHaveBeenCalled();

      await user.press(screen.getByRole('button', { name: 'Réessayer' }));

      expect(await screen.findByRole('header', { name: 'Session' })).toBeOnTheScreen();
    },
  );

  it('stays on « Données illisibles » and says so when its sign-out cannot remove the token', async () => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
    answer({ 'GET me': respond(200, meResponse()), 'POST mobile/auth/logout': respond(204) });
    jest.mocked(openDiverDatabase).mockRejectedValue(new Error('disk I/O error'));
    jest.mocked(purgeLocalData).mockRejectedValueOnce(new DatabasePurgeError());
    const user = userEvent.setup();
    await renderRouter(APP_ROOT, { initialUrl: '/' });

    await user.press(await screen.findByRole('button', { name: 'Se déconnecter' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(SIGN_OUT_FAILED);
    expect(screen.getByRole('header', { name: 'Données illisibles' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeEnabled();
    expect(device.token).toBe(TOKEN);
  });

  it('blocks on « Déconnexion inachevée » when the purge of another diver’s token leaves it', async () => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
    answer({ 'GET me': respond(200, otherDiver()), 'POST mobile/auth/logout': respond(204) });
    jest.mocked(purgeLocalData).mockRejectedValueOnce(new DatabasePurgeError());
    const user = userEvent.setup();

    await renderRouter(APP_ROOT, { initialUrl: '/login' });

    expect(await screen.findByRole('header', { name: 'Déconnexion inachevée' })).toBeOnTheScreen();
    expect(screen.getByText(SIGN_OUT_FAILED)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Se déconnecter' })).not.toBeOnTheScreen();
    expect(device.token).toBe(TOKEN);

    await user.press(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(purgeLocalData).toHaveBeenCalledTimes(2);
    expect(device).toEqual({ token: null, diverId: null, dbKey: false, isLocked: false });
  });

  it('purges at launch an orphan key left without a diver id nor a token', async () => {
    device = installFakeDevice({ token: null, diverId: null, dbKey: true });

    await renderRouter(APP_ROOT, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/login');
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
    expect(device).toEqual({ token: null, diverId: null, dbKey: false, isLocked: false });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('purges again at launch what a failed purge left without a token', async () => {
    device = installFakeDevice({ token: null, diverId: DIVER_ID });

    await renderRouter(APP_ROOT, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
    expect(device.diverId).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('purges and opens on the sign-in from « Se déconnecter » when the storage fails', async () => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
    answer({ 'GET me': respond(200, meResponse()), 'POST mobile/auth/logout': respond(204) });
    jest.mocked(openDiverDatabase).mockRejectedValue(new Error('disk I/O error'));
    const user = userEvent.setup();
    await renderRouter(APP_ROOT, { initialUrl: '/' });

    await user.press(await screen.findByRole('button', { name: 'Se déconnecter' }));

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(device).toEqual({ token: null, diverId: null, dbKey: false, isLocked: false });
  });

  it('asks to finish on the web when the profile is not done (screen 54)', async () => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
    answer({
      'GET me': respond(200, meResponse({ onboarding: 'profile-required', consent: null })),
    });

    await renderRouter(APP_ROOT, { initialUrl: '/dives/new' });

    expect(await screen.findByRole('header', { name: FINISH_ON_THE_WEB })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeOnTheScreen();
  });
});

describe('a consent asked for again (screen 71)', () => {
  const launch = (stored: MeResponse, initialUrl = '/') => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID }, toStoredProfile(stored));
    return renderRouter(APP_ROOT, { initialUrl });
  };
  const findBox = () => screen.findByRole('button', { name: /données de santé/ });

  it.each(['/', '/dives/new', '/dives/any/edit', '/settings'])(
    'keeps the log out of reach without a network (%s)',
    async (url) => {
      answer({});
      await launch(consentRequired(), url);

      expect(await screen.findByRole('header', { name: POLICY_CHANGED })).toBeOnTheScreen();
      expect(screen.getAllByRole('header')).toHaveLength(1);
      expect(purgeLocalData).not.toHaveBeenCalled();
    },
  );

  it('closes an open entry, and leaves one log behind once the diver agrees', async () => {
    let me = consentRequired();
    answer({
      'GET me': () => Promise.resolve(jsonResponse(200, me)),
      'POST me/consents': () => {
        me = meResponse();
        return Promise.resolve(jsonResponse(201, me));
      },
    });
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID }, toStoredProfile(meResponse()));
    await renderRouter(APP_ROOT, { initialUrl: '/dives' });
    await act(() => router.push('/dives/new'));
    const user = userEvent.setup();
    await user.press(await findBox());
    expect(screen).toHavePathname('/dives');
    await user.press(screen.getByRole('button', { name: 'Accepter et continuer' }));

    expect(await screen.findByRole('header', { name: 'Session' })).toBeOnTheScreen();
    expect(router.canGoBack()).toBe(false);
  });

  it('takes the place of the log as soon as the API asks, and stays at the next launch', async () => {
    answer({ 'GET me': respond(200, consentRequired()) });
    await launch(meResponse());
    expect(await screen.findByRole('header', { name: POLICY_CHANGED })).toBeOnTheScreen();
    await screen.unmount();

    answer({});
    await renderRouter(APP_ROOT, { initialUrl: '/' });
    expect(await screen.findByRole('header', { name: POLICY_CHANGED })).toBeOnTheScreen();
  });

  it('opens the log again once the diver agrees, for good', async () => {
    let me = consentRequired();
    answer({
      'GET me': () => Promise.resolve(jsonResponse(200, me)),
      'POST me/consents': () => {
        me = meResponse();
        return Promise.resolve(jsonResponse(201, me));
      },
    });
    await launch(consentRequired());
    const user = userEvent.setup();
    await user.press(await findBox());
    await user.press(screen.getByRole('button', { name: 'Accepter et continuer' }));

    expect(await screen.findByRole('header', { name: 'Session' })).toBeOnTheScreen();
    expect(screen.queryByText(POLICY_CHANGED)).toBeNull();
    const sent = fetchSpy.mock.calls.find(([, init]) => init?.method === 'POST')?.[1]?.body;
    expect(sent).toBe(
      JSON.stringify({ purpose: 'health_data_processing', policyVersion: '2026-11' }),
    );
    await screen.unmount();

    answer({});
    await renderRouter(APP_ROOT, { initialUrl: '/' });
    expect(await screen.findByRole('header', { name: 'Session' })).toBeOnTheScreen();
  });

  it('opens the deletion from « Refuser », and comes back from it', async () => {
    answer({ 'GET me': respond(200, consentRequired()) });
    await launch(consentRequired());
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Refuser' }));

    expect(screen).toHavePathname('/delete-account');
    expect(fetchSpy.mock.calls.every(([, init]) => (init?.method ?? 'GET') === 'GET')).toBe(true);
    // « Annuler », drawn by the system on iOS.
    await act(() => router.back());
    expect(await screen.findByRole('header', { name: POLICY_CHANGED })).toBeOnTheScreen();
  });

  it('keeps a screen under the deletion when it is asked for meanwhile', async () => {
    let me = meResponse();
    answer({ 'GET me': () => Promise.resolve(jsonResponse(200, me)) });
    await launch(meResponse(), '/settings');
    await act(() => router.push('/delete-account'));
    me = consentRequired();
    await act(() => changeAppState('background'));
    await act(() => changeAppState('active'));

    expect(screen).toHavePathname('/delete-account');
    expect(router.canGoBack()).toBe(true);
    await act(() => router.back());
    expect(await screen.findByRole('header', { name: POLICY_CHANGED })).toBeOnTheScreen();
  });

  it('is not put off by a sync refused before the check gets an answer', async () => {
    let isChecked = false;
    answer({
      'GET me': () => {
        if (isChecked) return Promise.reject(new TypeError('Network request failed'));
        isChecked = true;
        return Promise.resolve(jsonResponse(200, meResponse()));
      },
      'GET sync/pull?v=1': respond(403, { code: 'consent-required' }),
    });
    await launch(meResponse());
    expect(await screen.findByRole('header', { name: POLICY_CHANGED })).toBeOnTheScreen();
    await screen.unmount();

    answer({});
    await renderRouter(APP_ROOT, { initialUrl: '/' });
    expect(await screen.findByRole('header', { name: POLICY_CHANGED })).toBeOnTheScreen();
  });

  it('is not undone by a check asked before the diver agreed', async () => {
    const pending: (() => void)[] = [];
    let me = consentRequired();
    answer({
      'GET me': () => {
        const asked = me;
        return new Promise((resolve) => pending.push(() => resolve(jsonResponse(200, asked))));
      },
      'POST me/consents': () => {
        me = meResponse();
        return Promise.resolve(jsonResponse(201, me));
      },
    });
    await launch(consentRequired());
    const user = userEvent.setup();
    await user.press(await findBox());
    await waitFor(() => expect(pending).toHaveLength(1));
    await user.press(screen.getByRole('button', { name: 'Accepter et continuer' }));
    expect(await screen.findByRole('header', { name: 'Session' })).toBeOnTheScreen();

    // The answer from before is asked again, never shown.
    await act(() => pending[0]?.());
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(screen.queryByText(POLICY_CHANGED)).toBeNull();
    await act(() => pending[1]?.());
    expect(screen.queryByText(POLICY_CHANGED)).toBeNull();
  });

  it('leaves for the web when the app does not have the text of the policy', async () => {
    answer({});
    await launch({ ...consentRequired(), currentPolicyVersion: '2027-01' as '2026-11' });

    expect(await screen.findByRole('header', { name: POLICY_CHANGED })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Ouvrir edeep-diving.com' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /données de santé/ })).toBeNull();
  });
});

describe('launch with a stored profile', () => {
  it('deletes the account from the settings, and says so on the sign-in (screen 74)', async () => {
    answer({ 'GET me': respond(200, meResponse()), 'DELETE me': respond(204) });
    await renderRouter(APP_ROOT, { initialUrl: '/settings' });
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Supprimer mon compte' }));
    expect(screen).toHavePathname('/delete-account');
    await user.type(await screen.findByLabelText(/^Mot de passe, saisis-le/), PASSWORD);
    await user.press(screen.getByRole('button', { name: 'Supprimer définitivement' }));

    expect(await screen.findByText('Compte supprimé')).toBeOnTheScreen();
    expect(screen).toHavePathname('/login');
    expect(device.token).toBeNull();
  });

  it('says on the sign-in that every device is signed out, until the diver types', async () => {
    answer({ 'GET me': respond(200, meResponse()), 'POST auth/logout-all': respond(204) });
    await renderRouter(APP_ROOT, { initialUrl: '/settings' });
    await signOutFromSettings('Déconnecter tous les appareils');

    expect(await screen.findByText('Tous tes appareils sont déconnectés')).toBeOnTheScreen();
    expect(screen.queryByText('Ta session a expiré')).toBeNull();
    await userEvent.setup().type(screen.getByLabelText('E-mail'), 'l');
    expect(screen.queryByText('Tous tes appareils sont déconnectés')).toBeNull();
  });

  const EMPTY_PAGE: SyncPullResponse = {
    sites: [],
    buddies: [],
    events: [],
    participations: [],
    levels: null,
    nextCursor: 'cursor',
    hasMore: false,
    serverTime: '2026-12-22T10:00:00.000000Z',
  };
  // The first download, then the pull of the same cycle.
  const pulls = {
    'GET sync/pull?v=1': respond(200, EMPTY_PAGE),
    'GET sync/pull?v=1&cursor=cursor': respond(200, EMPTY_PAGE),
  };
  const pulled = () =>
    fetchedPaths().filter((path) => typeof path === 'string' && path.includes('/sync/pull'));

  beforeEach(() => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID }, toStoredProfile(meResponse()));
  });

  it('opens on the app without a network, and says the download failed', async () => {
    answer({});

    await renderRouter(APP_ROOT, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Session' })).toBeOnTheScreen();
    // The log and the sites, mounted together.
    expect(await screen.findAllByText('Le téléchargement n’a pas abouti')).toHaveLength(2);
    expect(device.token).toBe(TOKEN);
    expect(purgeLocalData).not.toHaveBeenCalled();

    answer({ 'GET me': respond(200, meResponse()), ...pulls });
    const [retry] = screen.getAllByRole('button', { name: 'Réessayer' });
    if (retry !== undefined) await userEvent.setup().press(retry);

    expect(await findLogUpToDate()).toBeOnTheScreen();
  });

  it.each([
    ['/sites', '/sites/site', '/sites/dives/event'],
    ['/dives', '/dives/sites/site', '/dives/event'],
  ])('opens a site and its dive without leaving the tab (%s)', async (home, sitePath, divePath) => {
    answer({
      'GET me': respond(200, meResponse()),
      ...pulls,
      'GET sync/pull?v=1': respond(200, {
        ...EMPTY_PAGE,
        sites: [syncSite('site', { name: 'Pointe de la Revellata' })],
        events: [syncEvent('event', 'site')],
        participations: [syncParticipation('participation', 'event')],
      }),
    });
    await renderRouter(APP_ROOT, { initialUrl: home });
    const user = userEvent.setup();
    if (home === '/dives') {
      await user.press(await screen.findByRole('button', { name: /^Plongée 1,/ }));
      await user.press(await screen.findByRole('header', { name: /^Plongée 1,/ }));
    } else {
      await user.press(await screen.findByRole('button', { name: 'Liste' }));
      await user.press(
        await screen.findByRole('button', { name: /^Pointe de la Revellata.*1 plongée$/ }),
      );
    }
    expect(screen).toHavePathname(sitePath);

    const detail = within(await screen.findByTestId('site-detail'));
    await user.press(detail.getByRole('button', { name: /^Plongée 1,/ }));
    expect(screen).toHavePathname(divePath);

    await act(() => router.back());
    expect(screen).toHavePathname(sitePath);
    await act(() => router.dismissTo(home === '/dives' ? '/dives' : '/sites'));
    expect(screen).toHavePathname(home);
  });

  it('shows the pulled dives, and reads them again after each sync', async () => {
    const site = syncSite('site', { name: 'Pointe de la Revellata' });
    const dive = {
      sites: [site],
      events: [syncEvent('event', 'site')],
      participations: [syncParticipation('participation', 'event')],
    };
    answer({
      'GET me': respond(200, meResponse()),
      ...pulls,
      'GET sync/pull?v=1': respond(200, { ...EMPTY_PAGE, ...dive }),
    });
    await renderRouter(APP_ROOT, { initialUrl: '/sites' });
    // In the log and in the sites, mounted together.
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Liste' }));
    await waitFor(() => expect(screen.getAllByText('Pointe de la Revellata')).toHaveLength(2));
    expect(screen.getByLabelText('1 plongée, 42 minutes')).toBeOnTheScreen();

    const renamed = { ...site, name: 'Punta Revellata' };
    answer({
      'GET me': respond(200, meResponse()),
      'GET sync/pull?v=1&cursor=cursor': respond(200, { ...EMPTY_PAGE, sites: [renamed] }),
    });
    await act(() => {
      changeAppState('background');
      changeAppState('active');
    });

    await waitFor(() => expect(screen.getAllByText('Punta Revellata')).toHaveLength(2));
  });

  it('syncs again back from the background only', async () => {
    answer({ 'GET me': respond(200, meResponse()), ...pulls });
    await renderRouter(APP_ROOT, { initialUrl: '/' });
    await findLogUpToDate();
    expect(pulled()).toHaveLength(2);

    await act(() => {
      changeAppState('inactive');
      changeAppState('active');
    });
    expect(pulled()).toHaveLength(2);

    await act(() => {
      changeAppState('background');
      changeAppState('active');
    });
    expect(await findLogUpToDate()).toBeOnTheScreen();
    expect(pulled()).toHaveLength(3);
  });

  it('returns to the sign-in, the data kept, when the API refuses the token afterwards', async () => {
    await seedUnsynced(3);
    answer({ 'GET me': respond(401, { code: 'unauthenticated' }) });

    await renderRouter(APP_ROOT, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(
      screen.getByText('Reconnecte-toi : tes 3 modifications sont gardées sur l’appareil.'),
    ).toBeOnTheScreen();
    expect(device).toEqual({ token: null, diverId: DIVER_ID, dbKey: false, isLocked: true });
    expect(purgeLocalData).not.toHaveBeenCalled();
    expect(pulled()).toHaveLength(0);
  });

  it('revokes, purges and pulls nothing when the token is another diver’s', async () => {
    const other = meResponse({ diver: { ...meResponse().diver, id: OTHER_DIVER_ID } });
    answer({ 'GET me': respond(200, other), 'POST mobile/auth/logout': respond(204) });

    await renderRouter(APP_ROOT, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(fetchedPaths()).toContain(`${API_BASE_URL}/mobile/auth/logout`);
    expect(device.token).toBeNull();
    expect(pulled()).toHaveLength(0);
  });

  it('never opens the app again on a session it could not end', async () => {
    answer({ 'GET me': respond(200, otherDiver()), 'POST mobile/auth/logout': respond(204) });
    jest.mocked(purgeLocalData).mockRejectedValueOnce(new DatabasePurgeError());
    await renderRouter(APP_ROOT, { initialUrl: '/' });
    await screen.findByRole('header', { name: 'Déconnexion inachevée' });

    // Offline now: the stored profile would sign in again.
    answer({});
    await userEvent.setup().press(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(device.token).toBeNull();
  });

  it('blocks on « Déconnexion inachevée » when a sign-out fails with the database closed', async () => {
    answer({ 'GET me': respond(200, meResponse()), ...pulls });
    await renderRouter(APP_ROOT, { initialUrl: '/settings' });
    await findLogUpToDate();
    const connection = await openDiverDatabase(DIVER_ID);
    jest.mocked(purgeLocalData).mockImplementationOnce(async () => {
      await endTransactions(connection);
      throw new DatabasePurgeError();
    });

    await signOutFromSettings();

    expect(await screen.findByRole('header', { name: 'Déconnexion inachevée' })).toBeOnTheScreen();
  });

  it('joins a sign-out to the end already in progress', async () => {
    const other = meResponse({ diver: { ...meResponse().diver, id: OTHER_DIVER_ID } });
    let finishLogout: () => void = () => undefined;
    answer({
      'GET me': respond(200, other),
      'POST mobile/auth/logout': () =>
        new Promise((resolve) => {
          finishLogout = () => resolve(jsonResponse(204));
        }),
    });
    await renderRouter(APP_ROOT, { initialUrl: '/settings' });
    await waitFor(() => expect(fetchedPaths()).toContain(`${API_BASE_URL}/mobile/auth/logout`));

    await signOutFromSettings();
    await act(() => {
      finishLogout();
    });

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
    expect(
      fetchedPaths().filter((path) => path === `${API_BASE_URL}/mobile/auth/logout`),
    ).toHaveLength(1);
  });

  it('still syncs after a sign-out that failed', async () => {
    answer({
      'GET me': respond(200, meResponse()),
      'POST mobile/auth/logout': respond(204),
      ...pulls,
    });
    await renderRouter(APP_ROOT, { initialUrl: '/settings' });
    await findLogUpToDate();
    jest.mocked(purgeLocalData).mockRejectedValueOnce(new DatabasePurgeError());
    await signOutFromSettings();
    await screen.findByRole('alert');

    await act(() => {
      changeAppState('background');
      changeAppState('active');
    });

    expect(await findLogUpToDate()).toBeOnTheScreen();
    expect(pulled()).toHaveLength(3);
  });
});

describe('sign-out', () => {
  beforeEach(() => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
  });

  it.each<[string, FakeRoutes[string]]>([
    ['the API signs out', respond(204)],
    ['the API cannot be reached', undefined],
    ['the API answers 401', respond(401, { code: 'unauthenticated' })],
  ])('purges and returns to the sign-in when %s', async (_case, logout) => {
    answer({ 'GET me': respond(200, meResponse()), 'POST mobile/auth/logout': logout });
    await renderRouter(APP_ROOT, { initialUrl: '/settings' });

    await signOutFromSettings();

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/login');
    expect(fetchedPaths()).toContain(`${API_BASE_URL}/mobile/auth/logout`);
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
    expect(device).toEqual({ token: null, diverId: null, dbKey: false, isLocked: false });
  });

  it('ends signed out when the purge fails after deleting the token', async () => {
    answer({ 'GET me': respond(200, meResponse()), 'POST mobile/auth/logout': respond(204) });
    jest.mocked(purgeLocalData).mockImplementationOnce(() => {
      device.token = null;
      return Promise.reject(new DatabasePurgeError());
    });
    await renderRouter(APP_ROOT, { initialUrl: '/settings' });

    await signOutFromSettings();

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/login');
  });

  it('stays signed in, says so, and lets the diver retry when the token is still there', async () => {
    answer({ 'GET me': respond(200, meResponse()), 'POST mobile/auth/logout': respond(204) });
    jest.mocked(purgeLocalData).mockRejectedValueOnce(new DatabasePurgeError());
    await renderRouter(APP_ROOT, { initialUrl: '/settings' });

    await signOutFromSettings();

    expect(await screen.findByRole('alert')).toHaveTextContent(SIGN_OUT_FAILED);
    expect(screen.getByRole('header', { name: 'Session' })).toBeOnTheScreen();
    expect(device.token).toBe(TOKEN);
    const retry = screen.getByRole('button', { name: 'Se déconnecter' });
    expect(retry).toBeEnabled();

    await signOutFromSettings();

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(device).toEqual({ token: null, diverId: null, dbKey: false, isLocked: false });
  });
});

describe('401 of an authenticated call', () => {
  let current: Session | null = null;

  function Probe() {
    const session = useSession();
    current = session;
    return <Text>{session.status}</Text>;
  }

  /** The session shown now; fails when it is not signed in. */
  function signedIn(): Extract<Session, { status: 'signed-in' }> {
    if (current?.status !== 'signed-in') throw new Error('expected a signed-in session');
    return current;
  }

  beforeEach(async () => {
    current = null;
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
    answer({
      'GET me': respond(200, meResponse()),
      'POST mobile/auth/login': respond(200, loginResponse()),
      'POST mobile/auth/logout': respond(204),
    });
    await render(
      <SessionProvider>
        <Probe />
      </SessionProvider>,
    );
    await screen.findByText('signed-in');
  });

  it('locks once and signs out, however many calls are refused at once', async () => {
    const { onUnauthenticated } = signedIn();

    await act(() => {
      onUnauthenticated();
      onUnauthenticated();
      onUnauthenticated();
    });

    expect(await screen.findByText('signed-out')).toBeOnTheScreen();
    expect(writeLock).toHaveBeenCalledTimes(1);
    expect(purgeLocalData).not.toHaveBeenCalled();
    expect(device).toEqual({ token: null, diverId: DIVER_ID, dbKey: false, isLocked: true });
  });

  it('refuses a local write once a sign-out has begun, which would lose it', async () => {
    const { localWrites, store } = signedIn();
    await localWrites.transaction((tx) => tx.upsert('sites', syncSite('before')));
    let revoke: () => void = () => undefined;
    answer({
      'POST mobile/auth/logout': () =>
        new Promise((resolve) => (revoke = () => resolve(jsonResponse(204)))),
    });

    // One write is under way, another comes while the API is told.
    let finish: () => void = () => undefined;
    const underWay = localWrites.transaction(async (tx) => {
      await tx.upsert('sites', syncSite('during'));
      await new Promise<void>((resolve) => (finish = resolve));
    });
    const settled = Promise.allSettled([underWay]);
    const signingOut = signedIn().signOut();
    const late = localWrites.transaction((tx) => tx.upsert('sites', syncSite('late')));
    const lateSettled = Promise.allSettled([late]);
    finish();

    const refused = { status: 'rejected', reason: new ConnectionClosingError() };
    await expect(settled).resolves.toEqual([refused]);
    await expect(lateSettled).resolves.toEqual([refused]);
    await expect(store.transaction((tx) => tx.listIds('sites'))).resolves.toEqual(['before']);

    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    await act(async () => {
      revoke();
      await signingOut;
    });
    expect(screen.getByText('signed-out')).toBeOnTheScreen();
  });

  describe('signing out everywhere', () => {
    const everywhere = (reply: () => Promise<Response>) =>
      answer({ 'POST auth/logout-all': reply });

    it('ends every session on the API first, then erases the device and says so', async () => {
      everywhere(respond(204));
      await act(() => signedIn().signOutEverywhere());

      expect(current).toMatchObject({ status: 'signed-out', done: 'signed-out-everywhere' });
      expect(device).toEqual({ token: null, diverId: null, dbKey: false, isLocked: false });
      // The session is over already: not told twice.
      expect(fetchedPaths()).toContain(`${API_BASE_URL}/auth/logout-all`);
      expect(fetchedPaths()).not.toContain(`${API_BASE_URL}/mobile/auth/logout`);
    });

    it.each([
      ['there is no network', () => Promise.reject(new TypeError('Network request failed'))],
      ['the API fails', respond(500)],
    ])('changes nothing when %s', async (_case, reply) => {
      everywhere(reply);
      const { signOutEverywhere, localWrites } = signedIn();
      await act(() => expect(signOutEverywhere()).rejects.toBeInstanceOf(ApiError));

      expect(screen.getByText('signed-in')).toBeOnTheScreen();
      expect(device.token).toBe(TOKEN);
      expect(purgeLocalData).not.toHaveBeenCalled();
      await expect(
        localWrites.transaction((tx) => tx.upsert('sites', syncSite('after'))),
      ).resolves.toBeUndefined();
    });

    it('keeps the data when this session was already over', async () => {
      everywhere(respond(401, { code: 'unauthenticated' }));
      await act(() => signedIn().signOutEverywhere());

      expect(await screen.findByText('signed-out')).toBeOnTheScreen();
      expect(current).toMatchObject({ lock: { unsyncedCount: 0 } });
      expect(current).not.toHaveProperty('done');
      expect(purgeLocalData).not.toHaveBeenCalled();
    });

    it('refuses what is written meanwhile, which could never be sent', async () => {
      let reply: () => void = () => undefined;
      everywhere(() => new Promise((resolve) => (reply = () => resolve(jsonResponse(204)))));
      const { signOutEverywhere, localWrites } = signedIn();
      const leaving = signOutEverywhere();
      await expect(
        localWrites.transaction((tx) => tx.upsert('sites', syncSite('late'))),
      ).rejects.toBeInstanceOf(WritesPausedError);
      await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
      await act(async () => {
        reply();
        await leaving;
      });
      expect(screen.getByText('signed-out')).toBeOnTheScreen();
    });

    it('leaves alone a session opened since, and what it writes', async () => {
      let reply: () => void = () => undefined;
      answer({
        'POST auth/logout-all': () =>
          new Promise((resolve) => (reply = () => resolve(jsonResponse(204)))),
        'POST mobile/auth/login': respond(200, loginResponse()),
      });
      const { signOutEverywhere, onUnauthenticated } = signedIn();
      const leaving = signOutEverywhere();
      await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
      await act(() => onUnauthenticated());
      expect(await screen.findByText('signed-out')).toBeOnTheScreen();
      await act(async () => {
        await current?.signIn(EMAIL, PASSWORD, () => Promise.resolve(false));
      });
      await expect(
        signedIn().localWrites.transaction((tx) => tx.upsert('sites', syncSite('new'))),
      ).resolves.toBeUndefined();
      jest.mocked(purgeLocalData).mockClear();

      await act(async () => {
        reply();
        await leaving;
      });
      expect(screen.getByText('signed-in')).toBeOnTheScreen();
      expect(purgeLocalData).not.toHaveBeenCalled();
      expect(device.token).toBe(TOKEN);
    });

    it('never goes back to a revoked session: the erasure is tried again', async () => {
      everywhere(respond(204));
      jest.mocked(purgeLocalData).mockRejectedValueOnce(new DatabasePurgeError());
      await act(() => signedIn().signOutEverywhere());
      expect(current).toMatchObject({ status: 'unavailable', reason: 'sign-out' });

      await act(() => current?.retry());
      expect(await screen.findByText('signed-out')).toBeOnTheScreen();
      expect(device).toEqual({ token: null, diverId: null, dbKey: false, isLocked: false });
    });

    it('erases the data all the same when a sync finds the session over first', async () => {
      let reply: () => void = () => undefined;
      everywhere(() => new Promise((resolve) => (reply = () => resolve(jsonResponse(204)))));
      const { signOutEverywhere, onUnauthenticated } = signedIn();
      const leaving = signOutEverywhere();
      await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
      await act(async () => {
        onUnauthenticated();
        reply();
        await leaving;
      });
      expect(current).toMatchObject({ lock: null, done: 'signed-out-everywhere' });
      expect(device).toEqual({ token: null, diverId: null, dbKey: false, isLocked: false });
    });
  });

  describe('deleting the account', () => {
    const DELETED = { token: null, diverId: null, dbKey: false, isLocked: false };
    const deletion = (reply: () => Promise<Response>) => answer({ 'DELETE me': reply });
    const unauthenticated = respond(401, { code: 'unauthenticated' });
    const noNetwork = () => Promise.reject(new TypeError('Network request failed'));
    /** The answer comes when the test says so. */
    const heldDeletion = () => {
      let settle: (response: Response) => void = () => undefined;
      deletion(() => new Promise((resolve) => (settle = resolve)));
      return (status: number, body?: unknown) => settle(jsonResponse(status, body));
    };
    const writeSite = (id: string) =>
      signedIn().localWrites.transaction((tx) => tx.upsert('sites', syncSite(id)));

    it('erases the device once the API has deleted the account, and says so', async () => {
      deletion(respond(204));
      await act(() => signedIn().deleteAccount(PASSWORD));

      expect(current).toMatchObject({ status: 'signed-out', lock: null, done: 'account-deleted' });
      expect(device).toEqual(DELETED);
      const [, init] = fetchSpy.mock.lastCall ?? [];
      expect(init).toMatchObject({
        method: 'DELETE',
        body: JSON.stringify({ password: PASSWORD }),
      });
      expect(fetchedPaths()).not.toContain(`${API_BASE_URL}/mobile/auth/logout`);
    });

    it('keeps the session on a wrong password, a 401 as well', async () => {
      deletion(respond(401, { code: 'invalid-credentials' }));
      await act(() =>
        expect(signedIn().deleteAccount('wrong')).rejects.toMatchObject({
          failure: { code: 'invalid-credentials' },
        }),
      );

      expect(screen.getByText('signed-in')).toBeOnTheScreen();
      expect(device.token).toBe(TOKEN);
      expect(purgeLocalData).not.toHaveBeenCalled();
      await expect(writeSite('after')).resolves.toBeUndefined();
    });

    it.each([
      ['there is no network', noNetwork],
      ['the API fails', respond(503)],
      ['there were too many attempts', respond(429, { code: 'too-many-attempts' })],
    ])('changes nothing when %s', async (_case, reply) => {
      deletion(reply);
      await act(() => expect(signedIn().deleteAccount(PASSWORD)).rejects.toBeInstanceOf(Error));

      expect(screen.getByText('signed-in')).toBeOnTheScreen();
      expect(purgeLocalData).not.toHaveBeenCalled();
    });

    it('keeps the data when the session was over before', async () => {
      deletion(unauthenticated);
      await act(() => signedIn().deleteAccount(PASSWORD));

      expect(await screen.findByText('signed-out')).toBeOnTheScreen();
      expect(current).toMatchObject({ lock: { unsyncedCount: 0 } });
      expect(purgeLocalData).not.toHaveBeenCalled();
    });

    it('lets its own answer tell how the session ends, whatever a sync hears first', async () => {
      const reply = heldDeletion();
      const { onUnauthenticated } = signedIn();
      const deleting = signedIn().deleteAccount(PASSWORD);
      await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
      await act(() => onUnauthenticated());
      expect(screen.getByText('signed-in')).toBeOnTheScreen();

      await act(async () => {
        reply(204);
        await deleting;
      });
      expect(current).toMatchObject({ lock: null, done: 'account-deleted' });
      expect(purgeLocalData).toHaveBeenCalledTimes(1);
    });

    it('refuses what is written meanwhile', async () => {
      const reply = heldDeletion();
      const deleting = signedIn().deleteAccount(PASSWORD);
      await expect(writeSite('late')).rejects.toBeInstanceOf(WritesPausedError);
      await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
      await act(async () => {
        reply(204);
        await deleting;
      });
      expect(screen.getByText('signed-out')).toBeOnTheScreen();
    });

    it('erases the device, claiming nothing, when a deletion without an answer ends the session', async () => {
      deletion(noNetwork);
      await act(() => expect(signedIn().deleteAccount(PASSWORD)).rejects.toBeInstanceOf(ApiError));
      deletion(unauthenticated);
      await act(() => signedIn().deleteAccount(PASSWORD));

      expect(await screen.findByText('signed-out')).toBeOnTheScreen();
      expect(current).toMatchObject({ lock: null, done: 'device-erased' });
      expect(device).toEqual(DELETED);
    });

    it('keeps the data when another call is refused after a mere network failure', async () => {
      await seedUnsynced(3);
      deletion(noNetwork);
      await act(() => expect(signedIn().deleteAccount(PASSWORD)).rejects.toBeInstanceOf(ApiError));
      await act(() => signedIn().onUnauthenticated());

      expect(await screen.findByText('signed-out')).toBeOnTheScreen();
      expect(current).toMatchObject({ lock: { unsyncedCount: 3 } });
      expect(purgeLocalData).not.toHaveBeenCalled();
    });

    it('takes up the 401 heard meanwhile when its own answer never comes', async () => {
      const reply = heldDeletion();
      const { onUnauthenticated, deleteAccount } = signedIn();
      const deleting = deleteAccount(PASSWORD);
      await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
      await act(async () => {
        onUnauthenticated();
        reply(504);
        await deleting;
      });
      expect(screen.getByText('signed-out')).toBeOnTheScreen();
      expect(current).toMatchObject({ lock: null, done: 'device-erased' });
    });

    it('learns nothing of the account from an answer asked before the deletion', async () => {
      let identify: () => void = () => undefined;
      answer({
        'GET me': () =>
          new Promise((resolve) => (identify = () => resolve(jsonResponse(200, meResponse())))),
        'DELETE me': respond(504),
      });
      const checking = signedIn().check();
      await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
      await act(() => expect(signedIn().deleteAccount(PASSWORD)).rejects.toBeInstanceOf(ApiError));
      await act(async () => {
        identify();
        await checking;
      });
      await act(() => signedIn().onUnauthenticated());
      await waitFor(() => expect(current).toMatchObject({ done: 'device-erased' }));
    });

    it('erases it as well when another call is the one refused', async () => {
      deletion(respond(502));
      await act(() => expect(signedIn().deleteAccount(PASSWORD)).rejects.toBeInstanceOf(ApiError));
      await act(() => signedIn().onUnauthenticated());

      expect(await screen.findByText('signed-out')).toBeOnTheScreen();
      expect(current).toMatchObject({ done: 'device-erased' });
      expect(device).toEqual(DELETED);
    });

    it.each([
      [
        'the API recognises the session',
        async () => {
          answer({ 'GET me': respond(200, meResponse()) });
          await signedIn().check();
        },
      ],
      ['the diver writes in the log', () => writeSite('since')],
      [
        'the password is refused',
        async () => {
          deletion(respond(401, { code: 'invalid-credentials' }));
          await signedIn()
            .deleteAccount('wrong')
            .catch(() => undefined);
        },
      ],
    ])('keeps the data of a session that expires after %s', async (_case, goOn) => {
      deletion(respond(504));
      await act(() => expect(signedIn().deleteAccount(PASSWORD)).rejects.toBeInstanceOf(ApiError));
      await act(async () => {
        await goOn();
      });
      await act(() => signedIn().onUnauthenticated());

      expect(await screen.findByText('signed-out')).toBeOnTheScreen();
      expect(current).toMatchObject({ lock: { unsyncedCount: 0 } });
      expect(purgeLocalData).not.toHaveBeenCalled();
    });

    it.each([
      ['with the token', { ...DELETED, token: TOKEN }],
      ['once the token is gone', DELETED],
    ])(
      'says it is done only when the device is erased whole: a purge failed %s',
      async (_, left) => {
        deletion(respond(204));
        jest.mocked(purgeLocalData).mockImplementationOnce(() => {
          device.token = left.token;
          return Promise.reject(new DatabasePurgeError());
        });
        await act(() => signedIn().deleteAccount(PASSWORD));
        expect(current).toMatchObject({ status: 'unavailable', reason: 'sign-out' });

        await act(() => current?.retry());
        expect(await screen.findByText('signed-out')).toBeOnTheScreen();
        expect(current).toMatchObject({ lock: null, done: 'account-deleted' });
        expect(device).toEqual(DELETED);
      },
    );
  });

  it('leaves a session opened since then alone', async () => {
    const stale = signedIn().onUnauthenticated;
    await act(() => signedIn().signOut());
    await act(() => {
      if (current === null) throw new Error('no session');
      return current.signIn(EMAIL, PASSWORD, () => Promise.resolve(false));
    });
    expect(screen.getByText('signed-in')).toBeOnTheScreen();
    jest.mocked(purgeLocalData).mockClear();

    await act(() => {
      stale();
    });

    expect(screen.getByText('signed-in')).toBeOnTheScreen();
    expect(purgeLocalData).not.toHaveBeenCalled();
    expect(device.token).toBe(TOKEN);

    await act(() => {
      signedIn().onUnauthenticated();
    });

    expect(await screen.findByText('signed-out')).toBeOnTheScreen();
    expect(device.isLocked).toBe(true);
  });

  it('hides the data and keeps the token when the lock cannot be written', async () => {
    const { onUnauthenticated } = signedIn();
    jest.mocked(writeLock).mockRejectedValueOnce(new Error('keychain'));

    await act(() => {
      onUnauthenticated();
    });

    expect(await screen.findByText('signed-out')).toBeOnTheScreen();
    expect(current).toMatchObject({ lock: { unsyncedCount: 0 } });
    // A failed sign-in says nothing of the data: the notice, and the count of the alerts, stay.
    await act(async () => {
      if (current === null) throw new Error('no session');
      answer({});
      await current.signIn(EMAIL, PASSWORD, () => Promise.resolve(false)).catch(() => undefined);
    });
    expect(current).toMatchObject({ lock: { unsyncedCount: 0 } });
    // The next launch gets the same 401.
    expect(device).toMatchObject({ token: TOKEN, diverId: DIVER_ID });
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it('erases the data when the diver signs out while the session expires', async () => {
    const { onUnauthenticated, signOut } = signedIn();

    await act(async () => {
      onUnauthenticated();
      await signOut();
    });

    expect(screen.getByText('signed-out')).toBeOnTheScreen();
    expect(current).toMatchObject({ lock: null });
    expect(device).toEqual({ token: null, diverId: null, dbKey: false, isLocked: false });
  });

  it('still locks on a 401 after a failed sign-out', async () => {
    jest.mocked(purgeLocalData).mockRejectedValueOnce(new DatabasePurgeError());
    await act(() => expect(signedIn().signOut()).rejects.toBeInstanceOf(SignOutError));
    expect(screen.getByText('signed-in')).toBeOnTheScreen();

    await act(() => {
      signedIn().onUnauthenticated();
    });

    expect(await screen.findByText('signed-out')).toBeOnTheScreen();
    expect(device).toEqual({ token: null, diverId: DIVER_ID, dbKey: false, isLocked: true });
  });

  it('starts no purge of its own during a sign-out', async () => {
    const { onUnauthenticated, signOut } = signedIn();

    await act(async () => {
      const leaving = signOut();
      onUnauthenticated();
      await leaving;
    });

    expect(screen.getByText('signed-out')).toBeOnTheScreen();
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
  });
});
