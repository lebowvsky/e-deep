import { render, screen, userEvent } from '@testing-library/react-native';

import {
  DatabaseNotEncryptedError,
  databaseBackupStatus,
  openDiverDatabase,
  readCipherVersion,
} from '@/shared/lib/db/database';
import { DatabasePurgeError, purgeLocalData } from '@/shared/lib/db/purge';

import { DEV_DIVER_ID } from '../useDevDatabase';
import { DevDbScreen } from './DevDbScreen';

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
jest.mock('../../../../modules/device-privacy');

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(readCipherVersion).mockResolvedValue('4.6.1 community');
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
    expect(
      screen.getByLabelText('Dossier de la base : /sandbox/Documents/SQLite'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Exclu de la sauvegarde iCloud : Oui')).toBeOnTheScreen();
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
});
