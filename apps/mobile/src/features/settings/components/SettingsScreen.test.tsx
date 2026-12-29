import { createMemoryLocalStore } from '@e-deep/client/testing';
import { act, render, screen, userEvent } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import { meResponse } from '@/features/auth/testing/sessionFixtures';

import { ConnectionClosingError } from '@/shared/lib/db/transaction';
import type { LocalChanges } from '@/shared/lib/localStore/logbook';

import { LOST_CHANGE_UNREAD, SYNC_INCOMPLETE } from '../hooks/useSettingsSignOut';
import { SettingsScreen } from './SettingsScreen';

jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/sync/SyncProvider', () => ({ useSync: jest.fn() }));

const signOut = jest.fn(() => Promise.resolve());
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
    read: jest.fn(),
    countChanges,
    readSites: jest.fn(),
    readLevels: jest.fn(),
    readUnlistedChanges: jest.fn(),
    readLostChanges: jest.fn(),
    readConflict: jest.fn(),
  },
  drafts: { load: jest.fn(), save: jest.fn(), clear: jest.fn() },
  downloadMark: { read: jest.fn(), write: jest.fn() },
  countUnsynced,
  check: jest.fn(),
  onUnauthenticated: jest.fn(),
  signIn: jest.fn(),
  signOut,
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

/** Presses « Se déconnecter »; the message and the buttons of the system alert it opens. */
async function askSignOut() {
  await render(<SettingsScreen />);
  await userEvent.setup().press(screen.getByRole('button', { name: 'Se déconnecter' }));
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

    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeBusy();
    await act(() => finish());
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).not.toBeBusy();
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

  it.each(['finish-on-web', 'client-outdated'] as const)(
    'offers no sync while it is paused (%s)',
    async (issue) => {
      jest.mocked(useSync).mockReturnValue(syncWith(issue));

      const { labels } = await askSignOut();

      expect(labels).toEqual(['Annuler', 'Se déconnecter quand même']);
    },
  );

  it('warns without a number when they cannot be counted', async () => {
    countUnsynced.mockRejectedValue(new Error('database is locked'));

    const { message } = await askSignOut();

    expect(message).toContain('Les modifications non synchronisées seront perdues.');
  });
});
