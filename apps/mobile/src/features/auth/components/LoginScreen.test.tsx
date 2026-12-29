// The sign-in, rendered by Expo Router with the real session; the API is a fake `fetch`, the device
// storage the mocked phase 5 modules (fakeDevice).
import { act, renderHook, userEvent } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import { AccessibilityInfo, Alert, Linking } from 'react-native';

import { DatabaseNotEncryptedError, openDiverDatabase } from '@/shared/lib/db/database';
import { purgeLocalData, switchDiver } from '@/shared/lib/db/purge';
import { writeToken } from '@/shared/lib/secureStore/secureStore';

import { CAN_RETRY, SIGNING_IN, useSignInForm } from '../hooks/useSignInForm';
import { SERVER_DOWN, UNREACHABLE } from '../signInFailure';
import { SessionProvider } from '../session/SessionProvider';
import { NO_BROWSER } from '@/shared/lib/openWebPage';

import { ERASE_FAILED, WHERE_TO_RESET } from './LoginScreen';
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
  OTHER_DIVER_ID,
  PASSWORD,
  TOKEN,
  type FakeRoutes,
} from '../testing/sessionFixtures';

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
jest.mock('@/shared/lib/db/purge', () => ({
  closeLocalData: jest.fn(),
  hasLeftoverData: jest.fn(),
  purgeLocalData: jest.fn(),
  switchDiver: jest.fn(),
}));
jest.mock('../../../../modules/device-privacy');

const APP_ROOT = './src/app';
const WAITING = 'Se connecter, attends avant de réessayer';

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
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    say.mockClear();
    await openSignIn();

    await signIn('', '');

    expect(screen.getByLabelText('E-mail, erreur, saisis ton adresse e-mail.')).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Mot de passe, erreur, saisis ton mot de passe.'),
    ).toBeOnTheScreen();
    expect(say.mock.calls).toEqual([['Saisis ton adresse e-mail.', { queue: true }]]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('says which field the server refuses', async () => {
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    say.mockClear();
    answer({
      'POST mobile/auth/login': respond(400, {
        code: 'validation-failed',
        fieldErrors: { email: ['invalid'] },
      }),
    });
    await openSignIn();

    await signIn();

    expect(await screen.findByLabelText(/^E-mail, erreur/)).toBeOnTheScreen();
    expect(say).toHaveBeenCalledTimes(1);
  });

  it('signs in: diver id, database, then token, and opens the log', async () => {
    answer({ 'POST mobile/auth/login': respond(200, loginResponse()) });
    await openSignIn();

    await signIn();

    expect(await screen.findByRole('header', { name: 'Session' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/dives');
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
    expect(device).toEqual({ token: null, diverId: null, dbKey: false, isLocked: false });
    // Typed again, the e-mail kept.
    expect(screen.getByLabelText('E-mail')).toHaveDisplayValue(EMAIL);
    expect(screen.getByLabelText('Mot de passe')).toHaveDisplayValue('');
  });

  it('keeps a password corrected while the refused one was being checked', async () => {
    let refuse: (response: Response) => void = () => undefined;
    answer({
      'POST mobile/auth/login': () =>
        new Promise<Response>((resolve) => {
          refuse = resolve;
        }),
    });
    await openSignIn();
    await signIn();

    await userEvent.setup().type(screen.getByLabelText('Mot de passe'), '2');
    await act(() => refuse(jsonResponse(401, { code: 'invalid-credentials' })));

    expect(await screen.findByRole('alert')).toBeOnTheScreen();
    expect(screen.getByLabelText('Mot de passe')).toHaveDisplayValue(`${PASSWORD}2`);
  });

  it('drops the last failure once a field is refused', async () => {
    answer({ 'POST mobile/auth/login': respond(401, { code: 'invalid-credentials' }) });
    await openSignIn();
    await signIn();
    expect(await screen.findByRole('alert')).toBeOnTheScreen();

    // The password was emptied.
    await userEvent.setup().press(screen.getByRole('button', { name: 'Se connecter' }));

    expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
    expect(
      screen.getByLabelText('Mot de passe, erreur, saisis ton mot de passe.'),
    ).toBeOnTheScreen();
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
      'Trop de tentatives. Réessaie dans 1:30.',
    );
    expect(
      screen.getByRole('alert', {
        name: 'Trop de tentatives. Réessaie dans 1 minute 30 secondes.',
      }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: WAITING })).toBeDisabled();
    expect(screen.getByText('Se connecter · 1:30')).toBeOnTheScreen();
  });

  it('enables the button again once the delay is over', async () => {
    jest.useFakeTimers();
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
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
      expect(await screen.findByRole('button', { name: WAITING })).toBeDisabled();

      await act(() => jest.advanceTimersByTimeAsync(1_000));
      expect(screen.getByText('Se connecter · 0:01')).toBeOnTheScreen();
      await act(() => jest.advanceTimersByTimeAsync(2_000));

      expect(screen.getByRole('button', { name: 'Se connecter' })).toBeEnabled();
      expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
      // The countdown itself is never said.
      expect(said.mock.calls.flat()).toEqual([
        SIGNING_IN,
        'Trop de tentatives. Réessaie dans 2 secondes.',
        CAN_RETRY,
      ]);
    } finally {
      said.mockRestore();
      jest.useRealTimers();
    }
  });

  it('says the connection failed when the API cannot be reached', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent');
    answer({});
    await openSignIn();

    await signIn();

    expect(await screen.findByRole('alert')).toHaveTextContent(UNREACHABLE);
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
    expect(screen.getByLabelText('Mot de passe')).toHaveDisplayValue(PASSWORD);
    focus.mockRestore();
  });

  it('says that the server is down', async () => {
    answer({ 'POST mobile/auth/login': respond(503) });
    await openSignIn();

    await signIn();

    expect(await screen.findByRole('alert')).toHaveTextContent(SERVER_DOWN);
  });

  it('says that the sign-in is in progress', async () => {
    answer({ 'POST mobile/auth/login': () => new Promise(() => undefined) });
    await openSignIn();

    await signIn();

    expect(screen.getByRole('button', { name: SIGNING_IN })).toHaveAccessibilityValue({
      text: 'en cours',
    });
    expect(screen.getByText('Connexion…')).toBeOnTheScreen();
  });

  it('shows and hides the password', async () => {
    await openSignIn();
    const user = userEvent.setup();

    await user.press(screen.getByRole('button', { name: 'Afficher le mot de passe' }));
    expect(screen.getByLabelText('Mot de passe')).toHaveProp('secureTextEntry', false);
    await user.press(screen.getByRole('button', { name: 'Masquer le mot de passe' }));
    expect(screen.getByLabelText('Mot de passe')).toHaveProp('secureTextEntry', true);
  });

  it('opens the forgotten password page of the web, or says where to go', async () => {
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await openSignIn();
    const user = userEvent.setup();

    await user.press(screen.getByRole('link', { name: 'Mot de passe oublié ?' }));
    expect(openUrl).toHaveBeenCalledWith('https://edeep-diving.com/forgot-password');
    expect(alert).not.toHaveBeenCalled();

    openUrl.mockRejectedValueOnce(new Error('no browser'));
    await user.press(screen.getByRole('link', { name: 'Mot de passe oublié ?' }));
    expect(alert).toHaveBeenCalledWith(NO_BROWSER, WHERE_TO_RESET);
    openUrl.mockRestore();
    alert.mockRestore();
  });

  it('shows the logo, and says that sign-ups are not open yet', async () => {
    await openSignIn();

    expect(screen.getByRole('image', { name: 'edeep-diving' })).toBeOnTheScreen();
    expect(
      screen.getByText(
        'Pas encore de compte ? Les inscriptions ouvriront bientôt sur edeep-diving.com.',
      ),
    ).toBeOnTheScreen();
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
    expect(device).toEqual({ token: null, diverId: null, dbKey: false, isLocked: false });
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
    expect(device).toEqual({ token: null, diverId: null, dbKey: false, isLocked: false });
  });
});

describe('LoginScreen on an expired session', () => {
  const ERASE = 'Effacer les données de cet appareil';
  let alert: jest.SpiedFunction<typeof Alert.alert>;

  beforeEach(() => {
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  const shownAlert = () => {
    const [title, message, buttons = []] = alert.mock.lastCall ?? [];
    return {
      title,
      message,
      press: (label: string) =>
        act(() => {
          const button = buttons.find(({ text }) => text === label);
          if (button === undefined) throw new Error(`no button « ${label} »`);
          button.onPress?.();
        }),
    };
  };

  /** Launches the app on data kept for `diverId`, with `count` changes not synced. */
  async function openLocked(diverId: string, count: number) {
    device = installFakeDevice({ diverId, isLocked: true });
    const connection = await openDiverDatabase(diverId);
    for (let index = 0; index < count; index += 1) {
      await connection.runAsync(
        'INSERT INTO outbox (id_key, change, sent, delete_after_creation) VALUES (?, ?, 0, 0)',
        [`dive-${index}`, '{}'],
      );
    }
    await openSignIn();
  }

  it.each([
    [0, 'Reconnecte-toi : tes données sont gardées sur l’appareil.'],
    [1, 'Reconnecte-toi : ta modification est gardée sur l’appareil.'],
    [3, 'Reconnecte-toi : tes 3 modifications sont gardées sur l’appareil.'],
  ])('says the data is kept, with %i changes (screen 52)', async (count, message) => {
    await openLocked(DIVER_ID, count);

    expect(screen.getByText('Ta session a expiré')).toBeOnTheScreen();
    expect(screen.getByText(message)).toBeOnTheScreen();
    expect(screen.getByLabelText('E-mail')).toHaveDisplayValue('');
  });

  it('shows no notice without an expired session', async () => {
    await openSignIn();

    expect(screen.queryByText('Ta session a expiré')).not.toBeOnTheScreen();
  });

  it('gives the same diver their data back without asking', async () => {
    await openLocked(DIVER_ID, 3);
    answer({ 'POST mobile/auth/login': respond(200, loginResponse()) });

    await signIn();

    expect(await screen.findByRole('header', { name: 'Session' })).toBeOnTheScreen();
    expect(alert).not.toHaveBeenCalled();
    expect(purgeLocalData).not.toHaveBeenCalled();
    expect(device).toMatchObject({ token: TOKEN, isLocked: false });
  });

  it('asks before another account replaces the data, and keeps it on « Annuler » (screen 53)', async () => {
    await openLocked(OTHER_DIVER_ID, 3);
    answer({
      'POST mobile/auth/login': respond(200, loginResponse()),
      'POST mobile/auth/logout': respond(204),
    });

    await signIn();
    const { title, message, press } = shownAlert();
    expect(title).toBe('Effacer les données de l’ancien compte ?');
    expect(message).toBe(
      'Un autre compte a été utilisé sur cet appareil. Ses données locales doivent être effacées pour continuer. Ce qui est déjà synchronisé reste sur son compte.\n\n3 modifications non synchronisées seront perdues.',
    );
    await press('Annuler');

    expect(await screen.findByRole('button', { name: 'Se connecter' })).toBeEnabled();
    expect(screen.getByText('Ta session a expiré')).toBeOnTheScreen();
    expect(fetchSpy.mock.lastCall?.[0]).toBe(`${API_BASE_URL}/mobile/auth/logout`);
    expect(switchDiver).not.toHaveBeenCalled();
    expect(device).toMatchObject({ token: null, diverId: OTHER_DIVER_ID, isLocked: true });
  });

  it('replaces the data of the previous account once agreed', async () => {
    await openLocked(OTHER_DIVER_ID, 0);
    answer({ 'POST mobile/auth/login': respond(200, loginResponse()) });

    await signIn();
    const { message, press } = shownAlert();
    expect(message).toBe(
      'Un autre compte a été utilisé sur cet appareil. Ses données locales doivent être effacées pour continuer. Son carnet reste sur son compte.',
    );
    await press('Effacer et continuer');

    expect(await screen.findByRole('header', { name: 'Session' })).toBeOnTheScreen();
    expect(device).toMatchObject({ token: TOKEN, diverId: DIVER_ID, isLocked: false });
  });

  it('erases the device once confirmed, and still lets sign in (screen 75)', async () => {
    await openLocked(DIVER_ID, 1);

    await userEvent.setup().press(screen.getByRole('button', { name: ERASE }));
    const { title, message, press } = shownAlert();
    expect(title).toBe('Effacer les données de cet appareil ?');
    expect(message).toBe(
      'Ton compte reste intact sur E-Deep. Tout ce qui est sur cet appareil sera effacé.\n\n1 modification non synchronisée sera perdue.',
    );
    expect(purgeLocalData).not.toHaveBeenCalled();
    await press('Effacer quand même');

    expect(purgeLocalData).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Ta session a expiré')).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeEnabled();
    expect(screen.getByRole('button', { name: ERASE })).toBeEnabled();
  });

  it('says so when the device could not be erased, the notice still there', async () => {
    await openLocked(DIVER_ID, 0);
    jest.mocked(purgeLocalData).mockRejectedValueOnce(new Error('disk I/O error'));

    await userEvent.setup().press(screen.getByRole('button', { name: ERASE }));
    await shownAlert().press('Effacer');

    expect(await screen.findByRole('alert')).toHaveTextContent(ERASE_FAILED);
    expect(screen.getByText('Ta session a expiré')).toBeOnTheScreen();
  });
});

describe('LoginScreen when an erase stops halfway', () => {
  it('no longer says the data is kept once the lock is gone', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    device = installFakeDevice({ diverId: DIVER_ID, isLocked: true });
    await openSignIn();
    jest.mocked(purgeLocalData).mockImplementationOnce(() => {
      device.isLocked = false;
      return Promise.reject(new Error('disk I/O error'));
    });

    await userEvent
      .setup()
      .press(screen.getByRole('button', { name: 'Effacer les données de cet appareil' }));
    await act(() => {
      alert.mock.lastCall?.[2]?.[1]?.onPress?.();
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(ERASE_FAILED);
    expect(screen.queryByText('Ta session a expiré')).not.toBeOnTheScreen();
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
