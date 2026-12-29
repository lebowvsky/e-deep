import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { Stack } from 'expo-router';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';
import { meResponse } from '@/features/auth/testing/sessionFixtures';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import type { LocalDive } from '@/shared/lib/localStore/logbook';
import { MalformedLocalRowError } from '@/shared/lib/localStore/rows';
import { queryClient } from '@/shared/lib/query/queryClient';

import { LOCAL_DIVES } from '../../testing/localDives';
import { DiveDetailScreen } from './DiveDetailScreen';

const mockRouter = { replace: jest.fn(), dismissTo: jest.fn() };
jest.mock('expo-router', () => ({
  Stack: { Screen: jest.fn(() => null) },
  useRouter: () => mockRouter,
}));
jest.mock('react-native-safe-area-context', () => {
  const { default: mock }: { default: object } = jest.requireActual(
    'react-native-safe-area-context/jest/mock',
  );
  return mock;
});
jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/sync/SyncProvider', () => ({ useSync: jest.fn() }));

const read = jest.fn<Promise<LocalDive[]>, []>();
const SYNC: Sync = {
  isRunning: false,
  receivedDives: 0,
  hasLog: true,
  lastPulledAt: null,
  issue: null,
  refresh: jest.fn(),
};
const session: Session = {
  status: 'signed-in',
  me: meResponse(),
  store: { transaction: jest.fn() },
  logbook: { read },
  downloadMark: { read: jest.fn(), write: jest.fn() },
  countUnsynced: () => Promise.resolve(0),
  check: jest.fn(),
  onUnauthenticated: jest.fn(),
  signIn: jest.fn(),
  signOut: jest.fn(),
  eraseDevice: jest.fn(),
  retry: jest.fn(),
};

const show = (id: string) =>
  render(
    <QueryClientProvider client={queryClient}>
      <DiveDetailScreen id={id} />
    </QueryClientProvider>,
  );
const title = () => jest.mocked(Stack.Screen).mock.lastCall?.[0];

beforeEach(() => {
  jest.clearAllMocks();
  queryClient.clear();
  jest.mocked(useSession).mockReturnValue(session);
  jest.mocked(useSync).mockReturnValue(SYNC);
  read.mockResolvedValue(LOCAL_DIVES);
});

it('says every field of the dive, a value with its unit (screen 20)', async () => {
  await show('e3');

  expect(
    await screen.findByRole('header', { name: 'Plongée 3, Pointe de la Revellata' }),
  ).toBeOnTheScreen();
  for (const spoken of [
    'jeudi 9 avril 2026 à 10 heures 12',
    'Calvi, Corse',
    'Paliers respectés',
    'Profondeur max, 32,4 mètres, ton record personnel',
    'Durée, 48 minutes, sortie à 11 heures',
    'Eau au fond, 17 degrés, 19 degrés en surface',
    'Visibilité, 18 mètres, bonne',
    'Palier de sécurité, 3 minutes à 5 mètres',
    'Paliers de décompression, Aucun',
    'Plongée successive, Non',
    'Léa, toi, N2',
    'Lucas Bernard, N3, 2 plongées ensemble',
    'Inès Moreau, 1 plongée ensemble',
    'Gaz, Nitrox 32, 32 % O₂',
    'Pression, 200 bars au début, 60 bars à la fin, 140 bar consommés',
    'Lest, 6 kilos',
    'Météo, Ensoleillé, Air 18 °C',
    'Eau, 19 degrés en surface, 17 degrés au fond',
    'Structure, Calvi Plongée',
    'Mérou brun, 2 individus',
    'Tes plongées ici, 2',
    'Ta profondeur max ici, 32,4 mètres',
  ]) {
    expect(screen.getByLabelText(spoken)).toBeOnTheScreen();
  }
  expect(screen.getByText('Belle descente le long du tombant.')).toBeOnTheScreen();
});

it('never reads the dash of a value that was not entered (screen 21)', async () => {
  await show('e2');

  expect(await screen.findByLabelText('Lest, non renseigné')).toBeOnTheScreen();
  expect(screen.getByLabelText('Visibilité, non renseignée')).toBeOnTheScreen();
  expect(screen.getByLabelText('Eau au fond, non renseignée')).toBeOnTheScreen();
  expect(screen.getByLabelText('Mer, non renseignée')).toBeOnTheScreen();
  expect(screen.getByLabelText('Rien de renseigné')).toBeOnTheScreen();
  expect(screen.getByLabelText('Paliers à vérifier')).toBeOnTheScreen();
  // Not the deepest of the log.
  expect(screen.getByLabelText('Profondeur max, 18,6 mètres')).toBeOnTheScreen();
});

it('offers no action that does not work yet', async () => {
  await show('e3');
  await screen.findByRole('header', { name: 'Déroulé' });

  expect(
    screen.getAllByRole('button').map(({ props }) => String(props.accessibilityLabel)),
  ).toEqual(['Plongée précédente, 2, La Bibliothèque', 'Plongée suivante, aucune']);
});

it('leafs through the log in place, so that « back » leads to the log', async () => {
  await show('e3');
  const user = userEvent.setup();
  expect(await screen.findByLabelText('Plongée suivante, aucune')).toBeDisabled();

  await user.press(screen.getByLabelText('Plongée précédente, 2, La Bibliothèque'));

  expect(mockRouter.replace).toHaveBeenCalledWith({
    pathname: '/dives/[id]',
    params: { id: 'e2' },
  });
});

it('puts the site in the bar once the page scrolls past its name', async () => {
  await show('e3');
  const page = await screen.findByTestId('dive-detail');
  const name = screen.getByRole('header', { name: 'Plongée 3, Pointe de la Revellata' });
  await fireEvent(name, 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 150 } },
  });
  expect(title()).toEqual({ options: { title: '' } });

  await fireEvent.scroll(page, { nativeEvent: { contentOffset: { x: 0, y: 400 } } });
  expect(title()).toEqual({ options: { title: 'Pointe de la Revellata' } });

  await fireEvent.scroll(page, { nativeEvent: { contentOffset: { x: 0, y: 0 } } });
  expect(title()).toEqual({ options: { title: '' } });
});

it('says that a dive is not in the log, and leads back to it (screen 22)', async () => {
  await show('unknown');
  const user = userEvent.setup();
  expect(await screen.findByRole('header', { name: 'Plongée introuvable' })).toBeOnTheScreen();

  await user.press(screen.getByRole('button', { name: 'Retour au carnet' }));

  expect(mockRouter.dismissTo).toHaveBeenCalledWith('/dives');
});

it('does not say a dive is missing before the log is downloaded', async () => {
  jest.mocked(useSync).mockReturnValue({ ...SYNC, hasLog: false, isRunning: true });
  await show('e3');

  expect(screen.queryByText('Plongée introuvable')).not.toBeOnTheScreen();
  expect(read).not.toHaveBeenCalled();
});

it('offers to read again a log that cannot be read', async () => {
  read.mockRejectedValueOnce(new MalformedLocalRowError('event'));
  await show('e3');
  const user = userEvent.setup();

  await user.press(await screen.findByRole('button', { name: 'Réessayer' }));

  expect(await screen.findByRole('header', { name: 'Déroulé' })).toBeOnTheScreen();
});
