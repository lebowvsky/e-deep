import { createMemoryLocalStore } from '@e-deep/client/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, userEvent } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import { APP_OUTDATED } from '@/features/sync/syncStatus';
import { meResponse } from '@/features/auth/testing/sessionFixtures';

import { ConnectionClosingError } from '@/shared/lib/db/transaction';
import type { LocalChanges } from '@/shared/lib/localStore/logbook';

import { queryClient } from '@/shared/lib/query/queryClient';

import {
  LOST_CHANGE_UNREAD,
  SIGN_OUT_EVERYWHERE_FAILED,
  SYNC_INCOMPLETE,
} from '../hooks/useSettingsSignOut';
import { SettingsScreen } from './SettingsScreen';

// No native side gives the insets of the sheet, which waits for them.
jest.mock('react-native-safe-area-context', () => {
  const { default: mock }: { default: object } = jest.requireActual(
    'react-native-safe-area-context/jest/mock',
  );
  return mock;
});
const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }) }));
jest.mock('@/shared/config/version', () => ({ appVersion: () => '1.2.3' }));
jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/sync/SyncProvider', () => ({ useSync: jest.fn() }));

const signOut = jest.fn(() => Promise.resolve());
const signOutEverywhere = jest.fn(() => Promise.resolve());
const countUnsynced = jest.fn<Promise<number>, []>();
const countChanges = jest.fn<Promise<LocalChanges>, []>();
const refresh = jest.fn(() => Promise.resolve());
let alert: jest.SpiedFunction<typeof Alert.alert>;

const SESSION: Session = {
  status: 'signed-in',
  me: meResponse(),
  store: createMemoryLocalStore(),
  localWrites: createMemoryLocalStore(),
  logbook: {
    read: () => Promise.resolve([]),
    countChanges,
    readSites: jest.fn(),
    readLevels: jest.fn(),
    readUnlistedChanges: () => Promise.resolve([]),
    readLostChanges: () => Promise.resolve([]),
    readMergedSites: jest.fn(),
    readConflict: jest.fn(),
  },
  drafts: { load: jest.fn(), save: jest.fn(), clear: jest.fn() },
  downloadMark: { read: jest.fn(), write: jest.fn() },
  countUnsynced,
  check: jest.fn(),
  requireStep: jest.fn(),
  grantConsent: jest.fn(),
  onUnauthenticated: jest.fn(),
  signIn: jest.fn(),
  signOut,
  signOutEverywhere,
  deleteAccount: jest.fn(),
  eraseDevice: jest.fn(),
  retry: jest.fn(),
};

const syncWith = (issue: Sync['issue']): Sync => ({
  isRunning: false,
  receivedDives: 0,
  hasLog: true,
  lastPulledAt: null,
  issue,
  refresh,
  sendLocalWrite: jest.fn(),
});

beforeEach(() => {
  jest.clearAllMocks();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.mocked(useSession).mockReturnValue(SESSION);
  jest.mocked(useSync).mockReturnValue(syncWith(null));
  countUnsynced.mockResolvedValue(0);
  countChanges.mockResolvedValue({ waiting: 3, blocked: 0 });
});

afterEach(() => queryClient.clear());

const page = () => (
  <QueryClientProvider client={queryClient}>
    <SettingsScreen />
  </QueryClientProvider>
);

/** Presses « Se déconnecter »; the message and the buttons of the system alert it opens. */
async function askSignOut(name = 'Se déconnecter') {
  await render(page());
  await userEvent.setup().press(screen.getByRole('button', { name }));
  const [, message, buttons = []] = alert.mock.lastCall ?? [];
  return {
    message,
    labels: buttons.map(({ text }) => text),
    press: (label: string) =>
      act(() => {
        buttons.find(({ text }) => text === label)?.onPress?.();
      }),
  };
}

it('signs out only once the system alert is confirmed (screen 72)', async () => {
  await askSignOut();

  const [title, message, buttons] = alert.mock.lastCall ?? [];
  expect(title).toBe('Se déconnecter ?');
  expect(message).toBe(
    'Les données de cet appareil seront effacées. Ton carnet reste sur ton compte.',
  );
  expect(buttons?.map(({ text, style }) => [text, style])).toEqual([
    ['Annuler', 'cancel'],
    ['Se déconnecter', 'destructive'],
  ]);
  expect(signOut).not.toHaveBeenCalled();

  await act(() => {
    buttons?.[1]?.onPress?.();
  });

  expect(signOut).toHaveBeenCalledTimes(1);
});

describe('with changes not synced', () => {
  beforeEach(() => {
    countUnsynced.mockResolvedValue(3);
  });

  it('says what would be lost, and signs out all the same when asked', async () => {
    const { message, labels, press } = await askSignOut();

    expect(message).toBe(
      'Les données de cet appareil seront effacées.\n\n3 modifications non synchronisées seront perdues.',
    );
    expect(labels).toEqual(['Synchroniser d’abord', 'Se déconnecter quand même', 'Annuler']);

    await press('Se déconnecter quand même');

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('syncs, then signs out once nothing is left to send', async () => {
    const { press } = await askSignOut();
    countUnsynced.mockResolvedValue(0);

    await press('Synchroniser d’abord');

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('is busy while it syncs', async () => {
    let finish: () => void = () => undefined;
    refresh.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { press } = await askSignOut();

    await press('Synchroniser d’abord');

    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toHaveAccessibilityValue({
      text: 'en cours',
    });
    await act(() => finish());
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).not.toHaveAccessibilityValue({
      text: 'en cours',
    });
  });

  it('stays signed in and says so when something is left', async () => {
    const { press } = await askSignOut();

    await press('Synchroniser d’abord');

    expect(screen.getByRole('alert')).toHaveTextContent(SYNC_INCOMPLETE);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('sends to the notice of a lost change, the only thing left', async () => {
    countChanges.mockResolvedValue({ waiting: 0, blocked: 0 });
    const { press } = await askSignOut();

    await press('Synchroniser d’abord');

    expect(screen.getByRole('alert')).toHaveTextContent(LOST_CHANGE_UNREAD);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('leaves the sign-in screen alone when the session expires during the sync', async () => {
    const { press } = await askSignOut();
    countUnsynced.mockRejectedValue(new ConnectionClosingError());

    await press('Synchroniser d’abord');

    expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
    expect(signOut).not.toHaveBeenCalled();
  });

  it.each<[string, () => void]>([
    ['the app is too old', () => jest.mocked(useSync).mockReturnValue(syncWith('client-outdated'))],
    [
      'the consent is asked for',
      () =>
        jest
          .mocked(useSession)
          .mockReturnValue({ ...SESSION, me: meResponse({ onboarding: 'consent-required' }) }),
    ],
  ])('offers no sync while it is paused: %s', async (_case, pause) => {
    pause();

    const { labels } = await askSignOut();

    expect(labels).toEqual(['Annuler', 'Se déconnecter quand même']);
  });

  it('warns without a number when they cannot be counted', async () => {
    countUnsynced.mockRejectedValue(new Error('database is locked'));

    const { message } = await askSignOut();

    expect(message).toContain('Les modifications non synchronisées seront perdues.');
  });
});

describe('« Déconnecter tous les appareils » (screen 73)', () => {
  const EVERYWHERE = 'Déconnecter tous les appareils';
  const MESSAGE =
    'Toutes tes sessions seront fermées, ici, sur tes autres appareils et sur le web. Les données de cet appareil seront effacées.';

  it('asks first, then ends every session', async () => {
    const { message, labels, press } = await askSignOut(EVERYWHERE);
    expect(message).toBe(MESSAGE);
    expect(labels).toEqual(['Annuler', 'Tout déconnecter']);
    expect(signOutEverywhere).not.toHaveBeenCalled();

    await press('Tout déconnecter');
    expect(signOutEverywhere).toHaveBeenCalledTimes(1);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('offers to sync first what would be lost, then ends every session', async () => {
    countUnsynced.mockResolvedValue(1);
    const { message, labels, press } = await askSignOut(EVERYWHERE);
    expect(message).toBe(`${MESSAGE}\n\n1 modification non synchronisée sera perdue.`);
    expect(labels).toEqual(['Synchroniser d’abord', 'Tout déconnecter quand même', 'Annuler']);

    countUnsynced.mockResolvedValue(0);
    await press('Synchroniser d’abord');
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(signOutEverywhere).toHaveBeenCalledTimes(1);
  });

  it('says so when the API could not be told, and can be pressed again', async () => {
    signOutEverywhere.mockRejectedValueOnce(new Error('network'));
    const { press } = await askSignOut(EVERYWHERE);
    await press('Tout déconnecter');

    expect(screen.getByRole('alert')).toHaveTextContent(SIGN_OUT_EVERYWHERE_FAILED);
    expect(screen.getByRole('button', { name: EVERYWHERE })).toBeEnabled();

    // Another try starts afresh, and its own failure is the one shown.
    countUnsynced.mockResolvedValue(3);
    await userEvent.setup().press(screen.getByRole('button', { name: EVERYWHERE }));
    expect(screen.queryByRole('alert')).toBeNull();
    await act(() => {
      alert.mock.lastCall?.[2]?.find(({ text }) => text === 'Synchroniser d’abord')?.onPress?.();
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(SYNC_INCOMPLETE);
  });
});

describe('the screen (70)', () => {
  const pulled = { lastPulledAt: '2026-12-29T10:00:00.000000Z' } as const;

  it('says who is signed in, and the version', async () => {
    const me = meResponse();
    jest.mocked(useSession).mockReturnValue({
      ...SESSION,
      me: { ...me, diver: { ...me.diver, level: { agency: 'FFESSM', code: 'N2' } } },
    });
    await render(page());

    expect(screen.getByLabelText('Léa Marin, lea.marin@example.test, niveau N2')).toBeOnTheScreen();
    expect(screen.getByLabelText('Version 1.2.3')).toBeOnTheScreen();
  });

  it('names a diver whose stored profile has neither last name nor email', async () => {
    const { id, firstName } = meResponse().diver;
    jest.mocked(useSession).mockReturnValue({
      ...SESSION,
      me: { ...meResponse(), account: { role: 'diver' }, diver: { id, firstName } },
    });
    await render(page());
    expect(screen.getByLabelText('Léa')).toBeOnTheScreen();
  });

  it('gives the state of the sync, opens its details, and syncs', async () => {
    countChanges.mockResolvedValue({ waiting: 0, blocked: 0 });
    jest.mocked(useSync).mockReturnValue({ ...syncWith(null), ...pulled });
    await render(page());
    const user = userEvent.setup();
    await user.press(
      await screen.findByRole('button', {
        name: /^À jour, dernière synchronisation .*, voir le détail$/,
      }),
    );
    // The section, and the title of the sheet.
    expect(screen.getAllByRole('header', { name: 'Synchronisation' })).toHaveLength(2);
    await user.press(screen.getByRole('button', { name: 'Fermer' }));
    await user.press(screen.getByRole('button', { name: 'Synchroniser maintenant' }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('gives no state before the log is on the device', async () => {
    jest.mocked(useSync).mockReturnValue({ ...syncWith(null), hasLog: false, isRunning: true });
    await render(page());
    expect(screen.queryByText('État')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Synchroniser maintenant' }),
    ).toHaveAccessibilityValue({ text: 'en cours' });
  });

  it('says that the app is too old before the log was ever downloaded', async () => {
    jest.mocked(useSync).mockReturnValue({ ...syncWith('client-outdated'), hasLog: false });
    await render(page());
    expect(screen.getByText(APP_OUTDATED)).toBeOnTheScreen();
  });

  it('leads to the deletion of the account, which it does not start', async () => {
    await render(page());
    await userEvent.setup().press(screen.getByRole('button', { name: 'Supprimer mon compte' }));
    expect(mockNavigate).toHaveBeenCalledWith('/delete-account');
  });

  it('offers no sync to an outdated app', async () => {
    jest.mocked(useSync).mockReturnValue({ ...syncWith('client-outdated'), ...pulled });
    await render(page());
    expect(screen.getByText('Échec de la synchronisation')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Synchroniser maintenant' })).toBeNull();
  });
});
