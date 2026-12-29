import { createMemoryLocalStore } from '@e-deep/client/testing';
import { render, screen, userEvent } from '@testing-library/react-native';

import { useSession, type SessionState } from '@/features/auth/session/SessionProvider';

import {
  DatabaseNotEncryptedError,
  databaseBackupStatus,
  openDiverDatabase,
  readCipherVersion,
} from '@/shared/lib/db/database';
import { DatabasePurgeError, purgeLocalData } from '@/shared/lib/db/purge';

import { checkLocalStore } from '../checkLocalStore';
import { DEV_DIVER_ID } from '../useDevDatabase';
import { DevDbScreen } from './DevDbScreen';

jest.mock('@/shared/lib/mapCache');
jest.mock('@/shared/lib/db/database', () => {
  const actual: typeof import('@/shared/lib/db/database') = jest.requireActual(
    '@/shared/lib/db/database',
  );
  return {
    DatabaseNotEncryptedError: actual.DatabaseNotEncryptedError,
    openDiverDatabase: jest.fn(),
    readCipherVersion: jest.fn(),
    databaseBackupStatus: jest.fn(),
  };
});
jest.mock('@/shared/lib/db/purge', () => {
  const actual: typeof import('@/shared/lib/db/purge') =
    jest.requireActual('@/shared/lib/db/purge');
  return { DatabasePurgeError: actual.DatabasePurgeError, purgeLocalData: jest.fn() };
});
jest.mock('../checkLocalStore', () => ({ checkLocalStore: jest.fn() }));
jest.mock('../../../../modules/device-privacy');
jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));

function withSession(state: SessionState): void {
  jest.mocked(useSession).mockReturnValue({
    ...state,
    signIn: jest.fn(),
    signOut: jest.fn(),
    signOutEverywhere: jest.fn(),
    deleteAccount: jest.fn(),
    eraseDevice: jest.fn(),
    retry: jest.fn(),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  withSession({ status: 'signed-out', lock: null });
  jest.mocked(readCipherVersion).mockResolvedValue('4.6.1 community');
  jest.mocked(checkLocalStore).mockResolvedValue(true);
  jest.mocked(databaseBackupStatus).mockReturnValue({
    directory: '/sandbox/Documents/SQLite',
    excludedFromBackup: true,
  });
});

describe('DevDbScreen', () => {
  it('opens the development diver’s database and shows its encryption', async () => {
    await render(<DevDbScreen />);

    expect(await screen.findByLabelText('Version SQLCipher : 4.6.1 community')).toBeOnTheScreen();
    expect(openDiverDatabase).toHaveBeenCalledWith(DEV_DIVER_ID);
    expect(screen.getByLabelText('Base locale : Fonctionne')).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Dossier de la base : /sandbox/Documents/SQLite'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Exclu de la sauvegarde iCloud : Oui')).toBeOnTheScreen();
  });

  it('tells when the local store does not work on the device', async () => {
    jest.mocked(checkLocalStore).mockResolvedValue(false);

    await render(<DevDbScreen />);

    expect(await screen.findByLabelText('Base locale : En échec')).toBeOnTheScreen();
  });

  it('reports a refused database by its error class only', async () => {
    jest.mocked(openDiverDatabase).mockRejectedValueOnce(new DatabaseNotEncryptedError());

    await render(<DevDbScreen />);

    expect(
      await screen.findByRole('alert', { name: 'Ouverture refusée : DatabaseNotEncryptedError' }),
    ).toBeOnTheScreen();
  });

  it('purges on « Purger » and announces the result', async () => {
    jest.mocked(purgeLocalData).mockResolvedValue(undefined);
    const user = userEvent.setup();
    await render(<DevDbScreen />);
    await screen.findByLabelText('Version SQLCipher : 4.6.1 community');

    await user.press(screen.getByRole('button', { name: 'Purger' }));

    expect(purgeLocalData).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByRole('alert', {
        name: 'Données locales purgées : base, clé et session supprimées.',
      }),
    ).toBeOnTheScreen();
  });

  it('announces a failed purge', async () => {
    jest.mocked(purgeLocalData).mockRejectedValue(new DatabasePurgeError());
    const user = userEvent.setup();
    await render(<DevDbScreen />);

    await user.press(screen.getByRole('button', { name: 'Purger' }));

    expect(
      await screen.findByRole('alert', { name: 'Échec de la purge : DatabasePurgeError' }),
    ).toBeOnTheScreen();
  });

  it.each<[string, SessionState]>([
    [
      'signed in',
      {
        status: 'signed-in',
        me: {
          account: { role: 'diver' },
          diver: { id: DEV_DIVER_ID, firstName: 'Léa' },
          consent: null,
          currentPolicyVersion: '2026-11',
          onboarding: 'complete',
        },
        store: createMemoryLocalStore(),
        localWrites: createMemoryLocalStore(),
        logbook: {
          read: jest.fn(),
          countChanges: jest.fn(),
          readSites: jest.fn(),
          readLevels: jest.fn(),
          readUnlistedChanges: jest.fn(),
          readLostChanges: jest.fn(),
          readMergedSites: jest.fn(),
          readConflict: jest.fn(),
        },
        drafts: { load: jest.fn(), save: jest.fn(), clear: jest.fn() },
        downloadMark: { read: jest.fn(), write: jest.fn() },
        countUnsynced: () => Promise.resolve(0),
        check: jest.fn(),
        requireStep: jest.fn(),
        grantConsent: jest.fn(),
        onUnauthenticated: jest.fn(),
      },
    ],
    ['unavailable', { status: 'unavailable', reason: 'network' }],
  ])('opens nothing and asks to sign out when %s', async (_case, state) => {
    withSession(state);

    await render(<DevDbScreen />);

    expect(screen.getByText('Déconnecte-toi pour utiliser cet écran.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Purger' })).not.toBeOnTheScreen();
    expect(openDiverDatabase).not.toHaveBeenCalled();
    expect(purgeLocalData).not.toHaveBeenCalled();
  });

  it('opens nothing while the session is loading', async () => {
    withSession({ status: 'loading' });

    await render(<DevDbScreen />);

    expect(screen.queryByText('Déconnecte-toi pour utiliser cet écran.')).not.toBeOnTheScreen();
    expect(openDiverDatabase).not.toHaveBeenCalled();
  });
});
