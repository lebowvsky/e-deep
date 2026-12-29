import {
  createMemoryLocalStore,
  diveDeleteChange,
  T1,
  type MemoryLocalStore,
} from '@e-deep/client/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { Stack, type NativeStackNavigationOptions } from 'expo-router';
import { Alert } from 'react-native';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';
import { meResponse } from '@/features/auth/testing/sessionFixtures';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import type { LocalChanges, LocalDive } from '@/shared/lib/localStore/logbook';
import { MalformedLocalRowError } from '@/shared/lib/localStore/rows';
import { ConnectionClosingError } from '@/shared/lib/db/transaction';
import { queryClient } from '@/shared/lib/query/queryClient';

import { DiveNoticeProvider, DiveNoticeToast } from '../../DiveNotice';
import { FULL_DIVE, LOCAL_DIVES } from '../../testing/localDives';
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
const countChanges = jest.fn<Promise<LocalChanges>, []>();
const SYNC: Sync = {
  isRunning: false,
  receivedDives: 0,
  hasLog: true,
  lastPulledAt: null,
  issue: null,
  refresh: jest.fn(),
  sendLocalWrite: jest.fn(),
};
let alert: jest.SpiedFunction<typeof Alert.alert>;
/** Holds the dive e3, as the server has it. */
let device: MemoryLocalStore;
const session: Session = {
  status: 'signed-in',
  me: meResponse(),
  store: { transaction: jest.fn() },
  localWrites: { transaction: (work) => device.transaction(work) },
  logbook: { read, countChanges, readSites: jest.fn(), readLevels: jest.fn() },
  drafts: { load: jest.fn(), save: jest.fn(), clear: jest.fn() },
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
      <DiveNoticeProvider>
        <DiveDetailScreen id={id} />
        <DiveNoticeToast kind="deleted" />
      </DiveNoticeProvider>
    </QueryClientProvider>,
  );
const headerOptions = (): NativeStackNavigationOptions => {
  const { options = {} } = jest.mocked(Stack.Screen).mock.lastCall?.[0] ?? {};
  // Never a function here: the screen gives them as they are.
  return typeof options === 'function' ? {} : options;
};
const title = () => headerOptions().title;
/** The items of the menu that iOS draws. */
function menuItems() {
  const [menu] = headerOptions().unstable_headerRightItems?.({}) ?? [];
  return menu?.type === 'menu' ? menu.menu.items : [];
}
/** Chooses « Supprimer » in the menu, then `button` in the system alert. */
async function chooseDelete(button: string): Promise<void> {
  const [item] = menuItems();
  if (item?.type === 'action') item.onPress();
  const pressed = alert.mock.lastCall?.[2]?.find(({ text }) => text === button);
  await act(async () => {
    pressed?.onPress?.();
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  device = createMemoryLocalStore({
    tables: { events: [FULL_DIVE.event], participations: [FULL_DIVE.participation] },
  });
  queryClient.clear();
  jest.mocked(useSession).mockReturnValue(session);
  jest.mocked(useSync).mockReturnValue(SYNC);
  read.mockResolvedValue(LOCAL_DIVES);
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  countChanges.mockResolvedValue({ waiting: 0, blocked: 0 });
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
  expect(menuItems().map(({ label }) => label)).toEqual(['Supprimer']);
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
  expect(title()).toBe('');

  await fireEvent.scroll(page, { nativeEvent: { contentOffset: { x: 0, y: 400 } } });
  expect(title()).toBe('Pointe de la Revellata');

  await fireEvent.scroll(page, { nativeEvent: { contentOffset: { x: 0, y: 0 } } });
  expect(title()).toBe('');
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

it.each([
  ['waiting', 'En attente de synchronisation'],
  ['to-fix', 'À corriger'],
  ['refused', 'Refusée'],
  ['changed-elsewhere', 'Modifiée ailleurs'],
] as const)(
  'says what the server does not have of the dive (screen 23, %s)',
  async (unsent, name) => {
    read.mockResolvedValue([{ ...FULL_DIVE, unsent }]);
    await show('e3');

    expect(await screen.findByText(name)).toBeOnTheScreen();
  },
);

describe('deleting a dive (screen 39)', () => {
  it('asks first, and changes nothing when cancelled', async () => {
    await show('e3');
    await screen.findByRole('header', { name: 'Déroulé' });
    await chooseDelete('Annuler');

    expect(alert).toHaveBeenCalledWith(
      'Supprimer la plongée n° 3 ?',
      'Seule ta participation est supprimée, pas celle des autres membres de la palanquée.',
      expect.anything(),
      { cancelable: true },
    );
    expect(device.snapshot().tables.events.has('e3')).toBe(true);
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });

  it('deletes on the device, goes back to the log, says so and sends it', async () => {
    await show('e3');
    await screen.findByRole('header', { name: 'Déroulé' });
    // The log is read again, without the dive, while its screen leaves.
    read.mockResolvedValue(LOCAL_DIVES.filter(({ event }) => event.id !== 'e3'));
    jest.mocked(SYNC.sendLocalWrite).mockImplementation(() => queryClient.invalidateQueries());
    await chooseDelete('Supprimer');

    expect(await screen.findByText('Plongée n° 3 supprimée')).toBeOnTheScreen();
    expect(mockRouter.dismissTo).toHaveBeenCalledWith('/dives');
    expect(SYNC.sendLocalWrite).toHaveBeenCalledTimes(1);
    const { tables, outbox } = device.snapshot();
    expect(tables.events.has('e3')).toBe(false);
    expect(outbox.map(({ change }) => change)).toEqual([diveDeleteChange('e3', T1)]);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Plongée introuvable')).not.toBeOnTheScreen();
  });

  it('says that it failed, the dive still there', async () => {
    jest.spyOn(device, 'transaction').mockRejectedValue(new Error('disk full'));
    await show('e3');
    await screen.findByRole('header', { name: 'Déroulé' });
    await chooseDelete('Supprimer');

    expect(alert).toHaveBeenLastCalledWith(
      'La suppression n’a pas abouti',
      'La plongée est toujours là. Réessaie.',
    );
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    expect(SYNC.sendLocalWrite).not.toHaveBeenCalled();
    expect(screen.getByRole('header', { name: 'Déroulé' })).toBeOnTheScreen();
  });

  it('says nothing once the session has ended: its screens are leaving', async () => {
    jest.spyOn(device, 'transaction').mockRejectedValue(new ConnectionClosingError());
    await show('e3');
    await screen.findByRole('header', { name: 'Déroulé' });
    await chooseDelete('Supprimer');

    expect(alert).toHaveBeenCalledTimes(1);
  });
});
