// The sign-in, rendered by Expo Router with the real session; the API is a fake `fetch`, the device
// storage the mocked phase 5 modules (fakeDevice).
import { act, renderHook, userEvent } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';

import { DatabaseNotEncryptedError, openDiverDatabase } from '@/shared/lib/db/database';
import { purgeLocalData, switchDiver } from '@/shared/lib/db/purge';
import { writeToken } from '@/shared/lib/secureStore/secureStore';

import { useSignInForm } from '../hooks/useSignInForm';
import { SessionProvider } from '../session/SessionProvider';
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
  PASSWORD,
  TOKEN,
  type FakeRoutes,
} from '../testing/sessionFixtures';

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
  hasLeftoverData: jest.fn(),
  purgeLocalData: jest.fn(),
  switchDiver: jest.fn(),
}));
jest.mock('../../../../modules/device-privacy');

const APP_ROOT = './src/app';

let device: FakeDevice;
let fetchSpy: jest.SpiedFunction<typeof fetch>;

const answer = (routes: FakeRoutes) => fetchSpy.mockImplementation(fakeFetch(routes));
const respond = (status: number, body?: unknown, headers?: Record<string, string>) => () =>
  Promise.resolve(jsonResponse(status, body, headers));

const callOrder = (fn: (...args: never[]) => unknown) =>
  jest.mocked(fn).mock.invocationCallOrder[0] ?? Number.NaN;

async function openSignIn() {
  await renderRouter(APP_ROOT, { initialUrl: '/' });
  expect(await screen.findByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
}

async function signIn(email = EMAIL, password = PASSWORD) {
  const user = userEvent.setup();
  if (email !== '') await user.type(screen.getByLabelText('E-mail'), email);
  if (password !== '') await user.type(screen.getByLabelText('Mot de passe'), password);
  await user.press(screen.getByRole('button', { name: 'Se connecter' }));
}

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

describe('LoginScreen', () => {
  it('labels its fields for the keyboard and the password managers', async () => {
    await openSignIn();

    const email = screen.getByLabelText('E-mail');
    expect(email).toHaveProp('keyboardType', 'email-address');
    expect(email).toHaveProp('autoCapitalize', 'none');
    expect(email).toHaveProp('autoComplete', 'email');
    expect(email).toHaveProp('returnKeyType', 'next');
    const password = screen.getByLabelText('Mot de passe');
    expect(password).toHaveProp('secureTextEntry', true);
    expect(password).toHaveProp('autoComplete', 'current-password');
  });

  it('checks the fields before sending anything', async () => {
    await openSignIn();

    await signIn('', '');

    expect(screen.getByText('Saisis ton adresse e-mail.')).toBeOnTheScreen();
    expect(screen.getByText('Saisis ton mot de passe.')).toBeOnTheScreen();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('signs in: diver id, database, then token, and shows the first name', async () => {
    answer({ 'POST mobile/auth/login': respond(200, loginResponse()) });
    await openSignIn();

    await signIn();

    expect(await screen.findByRole('header', { name: 'Bonjour Léa' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
    expect(switchDiver).toHaveBeenCalledWith(DIVER_ID);
    expect(openDiverDatabase).toHaveBeenCalledWith(DIVER_ID);
    expect(callOrder(switchDiver)).toBeLessThan(callOrder(openDiverDatabase));
    expect(callOrder(openDiverDatabase)).toBeLessThan(callOrder(writeToken));
    expect(device).toMatchObject({ token: TOKEN, diverId: DIVER_ID });
  });

  it('says once that the e-mail or the password is wrong', async () => {
    answer({ 'POST mobile/auth/login': respond(401, { code: 'invalid-credentials' }) });
    await openSignIn();

    await signIn();

    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou mot de passe incorrect.');
    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeEnabled();
    expect(device).toEqual({ token: null, diverId: null, dbKey: false });
  });

  it('waits the delay of Retry-After after too many attempts', async () => {
    answer({
      'POST mobile/auth/login': respond(
        429,
        { code: 'too-many-attempts' },
        { 'Retry-After': '90' },
      ),
    });
    await openSignIn();

    await signIn();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Trop de tentatives. Réessaie dans 2 min.',
    );
    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeDisabled();
  });

  it('enables the button again once the delay is over', async () => {
    jest.useFakeTimers();
    try {
      answer({
        'POST mobile/auth/login': respond(
          429,
          { code: 'too-many-attempts' },
          { 'Retry-After': '2' },
        ),
      });
      await renderRouter(APP_ROOT, { initialUrl: '/' });
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.type(await screen.findByLabelText('E-mail'), EMAIL);
      await user.type(screen.getByLabelText('Mot de passe'), PASSWORD);
      await user.press(screen.getByRole('button', { name: 'Se connecter' }));
      expect(await screen.findByRole('button', { name: 'Se connecter' })).toBeDisabled();

      await jest.advanceTimersByTimeAsync(3_000);

      expect(screen.getByRole('button', { name: 'Se connecter' })).toBeEnabled();
      expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it('says the connection failed when the API cannot be reached', async () => {
    answer({});
    await openSignIn();

    await signIn();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Connexion impossible. Vérifie ta connexion et réessaie.',
    );
  });

  it('refuses to sign in without an encrypted database: purge, no token', async () => {
    answer({ 'POST mobile/auth/login': respond(200, loginResponse()) });
    jest.mocked(openDiverDatabase).mockRejectedValueOnce(new DatabaseNotEncryptedError());
    await openSignIn();

    await signIn();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cet appareil ne permet pas de chiffrer tes données : la connexion est impossible.',
    );
    expect(writeToken).not.toHaveBeenCalled();
    expect(purgeLocalData).toHaveBeenCalled();
    expect(device).toEqual({ token: null, diverId: null, dbKey: false });
    expect(screen).toHavePathname('/login');
  });

  it('stores nothing when the answer is off contract', async () => {
    answer({ 'POST mobile/auth/login': respond(200, { ...loginResponse(), token: 'edm_short' }) });
    await openSignIn();

    await signIn();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Une erreur est survenue. Réessaie dans un instant.',
    );
    expect(switchDiver).not.toHaveBeenCalled();
    expect(writeToken).not.toHaveBeenCalled();
    expect(device).toEqual({ token: null, diverId: null, dbKey: false });
  });
});

describe('useSignInForm', () => {
  it('starts one sign-in for two presses within the same render', async () => {
    answer({ 'POST mobile/auth/login': respond(200, loginResponse()) });
    const { result } = await renderHook(() => useSignInForm(jest.fn()), {
      wrapper: SessionProvider,
    });
    await act(() => {
      result.current.setEmail(EMAIL);
      result.current.setPassword(PASSWORD);
    });

    // Both presses read the same render: `isSubmitting` is still false for the second one.
    await act(() => {
      const { submit } = result.current;
      submit();
      submit();
    });

    const logins = fetchSpy.mock.calls.filter(
      ([url]) => url === `${API_BASE_URL}/mobile/auth/login`,
    );
    expect(logins).toHaveLength(1);
    expect(switchDiver).toHaveBeenCalledTimes(1);
  });
});
