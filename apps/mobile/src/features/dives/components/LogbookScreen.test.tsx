import { syncBuddy, syncEvent, syncParticipation, syncSite } from '@e-deep/client/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, userEvent } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';
import { DIVER_ID, meResponse } from '@/features/auth/testing/sessionFixtures';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import type { LocalDive } from '@/shared/lib/localStore/logbook';
import { MalformedLocalRowError } from '@/shared/lib/localStore/rows';
import { queryClient } from '@/shared/lib/query/queryClient';

import { LogbookScreen } from './LogbookScreen';

jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/sync/SyncProvider', () => ({ useSync: jest.fn() }));

const read = jest.fn<Promise<LocalDive[]>, []>();
const refresh = jest.fn<Promise<void>, []>();
let announce: jest.SpiedFunction<typeof AccessibilityInfo.announceForAccessibility>;

const UP_TO_DATE: Sync = {
  isRunning: false,
  receivedDives: 0,
  hasLog: true,
  lastPulledAt: new Date().toISOString(),
  issue: null,
  refresh,
};

const session: Session = {
  status: 'signed-in',
  me: meResponse(),
  store: { transaction: jest.fn() },
  logbook: { read },
  downloadMark: { read: jest.fn(), write: jest.fn() },
  check: jest.fn(),
  onUnauthenticated: jest.fn(),
  signIn: jest.fn(),
  signOut: jest.fn(),
  retry: jest.fn(),
};

const revellata = syncSite('s1', {
  name: 'Pointe de la Revellata',
  locality: 'Calvi',
  region: 'Corse',
});
const DIVES: LocalDive[] = [
  {
    number: 3,
    event: syncEvent('e3', 's1', { startedAt: '2026-04-09T10:05:00+02:00' }),
    participation: syncParticipation('p3', 'e3', { maxDepthM: 32.4, durationMin: 48 }),
    site: revellata,
    buddies: [
      syncBuddy('b1', { firstName: 'Lucas', lastName: 'Bernard' }),
      syncBuddy('b2', { firstName: 'Inès', lastName: 'Moreau' }),
    ],
  },
  {
    number: 2,
    event: syncEvent('e2', 's2', { startedAt: '2026-04-08T10:05:00+02:00' }),
    participation: syncParticipation('p2', 'e2', { maxDepthM: 18.6, durationMin: 52 }),
    site: syncSite('s2', { name: 'La Bibliothèque', region: 'Corse' }),
    buddies: [],
  },
  {
    number: 1,
    event: syncEvent('e1', 's3', { startedAt: '2026-03-22T10:05:00+01:00' }),
    participation: syncParticipation('p1', 'e1', { maxDepthM: 30.8, durationMin: 41 }),
    site: syncSite('s3', { name: 'Épave du Donator' }),
    buddies: [],
  },
];

/** The gesture is the system's: its handler is called. */
function pullToRefresh(): void {
  const { refreshControl }: { refreshControl?: { props: { onRefresh: () => void } } } =
    screen.getByTestId('logbook').props;
  refreshControl?.props.onRefresh();
}

const page = () => (
  <QueryClientProvider client={queryClient}>
    <LogbookScreen />
  </QueryClientProvider>
);
function withSync(change: Partial<Sync>): void {
  jest.mocked(useSync).mockReturnValue({ ...UP_TO_DATE, ...change });
}

beforeEach(() => {
  jest.clearAllMocks();
  queryClient.clear();
  announce = jest
    .spyOn(AccessibilityInfo, 'announceForAccessibility')
    .mockImplementation(() => undefined);
  jest.mocked(useSession).mockReturnValue(session);
  withSync({});
  read.mockResolvedValue(DIVES);
  refresh.mockResolvedValue(undefined);
});

describe('the log (screen 10)', () => {
  it('lists the dives by month, each read as one element', async () => {
    await render(page());

    expect(await screen.findByLabelText('3 plongées, 2 heures 21 minutes')).toHaveTextContent(
      '3 plongées · 2 h 21',
    );
    expect(
      screen.getByRole('header', { name: 'Avril 2026, 2 plongées, 1 heure 40 minutes' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('header', { name: 'Mars 2026, 1 plongée, 41 minutes' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByLabelText(
        'Plongée 3, jeudi 9 avril, Pointe de la Revellata, Calvi, Corse, 32,4 mètres, plongée la plus profonde, 48 minutes, avec Lucas Bernard et Inès Moreau',
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByLabelText(
        'Plongée 1, dimanche 22 mars, Épave du Donator, 30,8 mètres, 41 minutes',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('n° 3 · jeu. 9 avr.')).toBeOnTheScreen();
    expect(screen.getByText('Calvi · Corse')).toBeOnTheScreen();
  });

  it('offers nothing that does not work yet', async () => {
    await render(page());
    await screen.findByText('La Bibliothèque');

    expect(screen.queryByRole('button')).not.toBeOnTheScreen();
  });

  it('keeps the dives on screen when a sync fails, and offers to try again', async () => {
    withSync({ issue: 'unreachable' });
    await render(page());

    expect(await screen.findByText('La Bibliothèque')).toBeOnTheScreen();
    await userEvent
      .setup()
      .press(screen.getByRole('button', { name: 'Réessayer la synchronisation' }));

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('says how a requested sync goes, and only that one', async () => {
    let finish: () => void = () => undefined;
    refresh.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { rerender } = await render(page());
    await screen.findByText('La Bibliothèque');
    const sync = async (change: Partial<Sync>) => {
      withSync(change);
      await rerender(page());
    };

    await sync({ isRunning: true });
    await sync({ isRunning: false });
    expect(announce).not.toHaveBeenCalled();

    await act(() => pullToRefresh());
    await sync({ isRunning: true });
    await sync({ isRunning: false });
    await act(() => finish());

    expect(announce.mock.calls).toEqual([['Synchronisation en cours'], ['À jour']]);
  });

  it('says that an automatic sync failed', async () => {
    withSync({ isRunning: true });
    const { rerender } = await render(page());
    withSync({ issue: 'unreachable' });
    await rerender(page());

    expect(announce.mock.calls).toEqual([['Échec de la synchronisation']]);
  });

  it('says that the local data cannot be read, and reads it again', async () => {
    read.mockRejectedValueOnce(new MalformedLocalRowError('event'));
    await render(page());

    expect(await screen.findByRole('header', { name: 'Données illisibles' })).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByText('La Bibliothèque')).toBeOnTheScreen();
  });
});

it('says that the log is empty only once it is read (screen 14)', async () => {
  let answer: (dives: LocalDive[]) => void = () => undefined;
  read.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  await render(page());
  expect(screen.queryByText('Ton carnet est vide')).not.toBeOnTheScreen();

  await act(() => answer([]));

  expect(await screen.findByRole('header', { name: 'Ton carnet est vide' })).toBeOnTheScreen();
  expect(screen.queryByText(/^0 plongée/)).not.toBeOnTheScreen();
});

describe('the first download (screen 15)', () => {
  it('counts the dives received, and shows none of them', async () => {
    withSync({ hasLog: false, isRunning: true, lastPulledAt: null });
    const { rerender } = await render(page());
    withSync({ hasLog: false, isRunning: true, lastPulledAt: null, receivedDives: 84 });
    await rerender(page());

    expect(
      screen.getByLabelText('Téléchargement de ton carnet, 84 plongées reçues'),
    ).toBeOnTheScreen();
    expect(announce.mock.calls).toEqual([
      ['Téléchargement de ton carnet, 0 plongée reçue'],
      ['Téléchargement de ton carnet, 84 plongées reçues'],
    ]);
    expect(read).not.toHaveBeenCalled();
  });

  it('says that it failed and tries again', async () => {
    withSync({ hasLog: false, lastPulledAt: null, issue: 'unreachable' });
    await render(page());

    expect(
      screen.getByRole('header', { name: 'Le téléchargement n’a pas abouti' }),
    ).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledWith('Le téléchargement n’a pas abouti');
    await userEvent.setup().press(screen.getByRole('button', { name: 'Réessayer' }));

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(read).not.toHaveBeenCalled();
  });

  it('shows nothing while it is not known whether the log is there', async () => {
    withSync({ hasLog: undefined, isRunning: true, lastPulledAt: null });
    await render(page());

    expect(screen.queryByText(/./)).not.toBeOnTheScreen();
    expect(read).not.toHaveBeenCalled();
  });
});

it('keeps nothing of another diver in the same cache entry', async () => {
  await render(page());
  await screen.findByText('La Bibliothèque');

  expect(
    queryClient
      .getQueryCache()
      .getAll()
      .map(({ queryKey }) => queryKey),
  ).toEqual([['local', 'logbook', DIVER_ID]]);
});
