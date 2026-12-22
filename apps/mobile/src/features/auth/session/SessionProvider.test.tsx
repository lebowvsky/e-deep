// The session at launch and at sign-out, rendered by Expo Router; the API is a fake `fetch`, the
// device storage the mocked phase 5 modules (fakeDevice).
import { userEvent } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';

import { purgeLocalData } from '@/shared/lib/db/purge';

import { installFakeDevice, type FakeDevice } from '../testing/fakeDevice';
import {
  API_BASE_URL,
  restoreApiBaseUrl,
  setApiBaseUrl,
  DIVER_ID,
  fakeFetch,
  jsonResponse,
  meResponse,
  TOKEN,
  type FakeRoutes,
} from '../testing/sessionFixtures';

jest.mock('@/shared/config/variant', () => ({ appVariant: () => 'production' }));
jest.mock('@/shared/lib/devicePrivacy/prepareDevice', () => ({
  prepareDevice: () => Promise.resolve(),
}));
jest.mock('@/shared/lib/secureStore/secureStore', () => ({
  readToken: jest.fn(),
  writeToken: jest.fn(),
  readDiverId: jest.fn(),
}));
jest.mock('@/shared/lib/db/database', () => {
  const actual: typeof import('@/shared/lib/db/database') = jest.requireActual(
    '@/shared/lib/db/database',
  );
  return {
    DatabaseNotEncryptedError: actual.DatabaseNotEncryptedError,
    openDiverDatabase: jest.fn(),
  };
});
jest.mock('@/shared/lib/db/purge', () => ({ purgeLocalData: jest.fn(), switchDiver: jest.fn() }));
jest.mock('../../../../modules/device-privacy');

const APP_ROOT = './src/app';
const FINISH_ON_THE_WEB = 'Termine ton inscription sur edeep-diving.com, puis reviens ici.';

let device: FakeDevice;
let fetchSpy: jest.SpiedFunction<typeof fetch>;

const answer = (routes: FakeRoutes) => fetchSpy.mockImplementation(fakeFetch(routes));
const respond = (status: number, body?: unknown) => () =>
  Promise.resolve(jsonResponse(status, body));

const fetchedPaths = () => fetchSpy.mock.calls.map(([url]) => url);

beforeEach(() => {
  jest.clearAllMocks();
  setApiBaseUrl(API_BASE_URL);
  fetchSpy = jest.spyOn(globalThis, 'fetch');
  device = installFakeDevice();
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

    expect(await screen.findByRole('header', { name: 'Bonjour Léa' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
    expect(screen.queryByText(FINISH_ON_THE_WEB)).not.toBeOnTheScreen();
  });

  it('leaves the sign-in for the app when a session is restored', async () => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
    answer({ 'GET me': respond(200, meResponse()) });

    await renderRouter(APP_ROOT, { initialUrl: '/login' });

    expect(await screen.findByRole('header', { name: 'Bonjour Léa' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
  });

  it('purges and opens on the sign-in when the API refuses the token', async () => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
    answer({ 'GET me': respond(401, { code: 'unauthenticated' }) });

    await renderRouter(APP_ROOT, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/login');
    expect(purgeLocalData).toHaveBeenCalled();
    expect(device).toEqual({ token: null, diverId: null });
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

    expect(await screen.findByRole('header', { name: 'Bonjour Léa' })).toBeOnTheScreen();
  });

  it.each([
    ['the profile is not done', { onboarding: 'profile-required', consent: null }],
    ['the consent is missing', { onboarding: 'consent-required', consent: null }],
    [
      'the consent is for an older policy',
      {
        consent: { policyVersion: '2026-11', grantedAt: '2026-11-20T10:00:00.000Z' },
        currentPolicyVersion: '2027-01',
      },
    ],
  ])('asks to finish on the web when %s', async (_case, change) => {
    device = installFakeDevice({ token: TOKEN, diverId: DIVER_ID });
    answer({ 'GET me': respond(200, { ...meResponse(), ...change }) });

    await renderRouter(APP_ROOT, { initialUrl: '/' });

    expect(await screen.findByText(FINISH_ON_THE_WEB)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeOnTheScreen();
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
    const user = userEvent.setup();
    await renderRouter(APP_ROOT, { initialUrl: '/' });

    await user.press(await screen.findByRole('button', { name: 'Se déconnecter' }));

    expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/login');
    expect(fetchedPaths()).toContain(`${API_BASE_URL}/mobile/auth/logout`);
    expect(purgeLocalData).toHaveBeenCalledTimes(1);
    expect(device).toEqual({ token: null, diverId: null });
  });
});
