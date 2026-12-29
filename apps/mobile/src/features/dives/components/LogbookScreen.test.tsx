import {
  createMemoryLocalStore,
  diveChange,
  syncBuddy,
  syncEvent,
  syncParticipation,
  syncSite,
  T1,
  type MemoryLocalStore,
} from '@e-deep/client/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, userEvent, within } from '@testing-library/react-native';
import { Stack, useIsFocused } from 'expo-router';
import { AccessibilityInfo, Alert, BackHandler, Platform, StyleSheet } from 'react-native';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';
import { DIVER_ID, meResponse } from '@/features/auth/testing/sessionFixtures';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import { APP_OUTDATED } from '@/features/sync/syncStatus';
import type {
  LocalChanges,
  LocalConflict,
  LocalDive,
  LostChange,
  MergedSite,
  UnlistedChange,
} from '@/shared/lib/localStore/logbook';
import { MalformedLocalRowError } from '@/shared/lib/localStore/rows';
import { queryClient } from '@/shared/lib/query/queryClient';

import { ANNOUNCEMENT_DELAY_MS } from '../hooks/useCountAnnouncement';
import { DiveNoticeProvider } from '../DiveNotice';
import { LogbookScreen } from './LogbookScreen';
import { NewDiveFab } from './NewDiveFab';

// No native side gives the insets of the sheet, which waits for them.
jest.mock('react-native-safe-area-context', () => {
  const { default: mock }: { default: object } = jest.requireActual(
    'react-native-safe-area-context/jest/mock',
  );
  return mock;
});
const mockRouter = { navigate: jest.fn() };
// The header is the navigator's: only its visibility is asked for.
jest.mock('expo-router', () => ({
  Stack: { Screen: jest.fn(() => null) },
  useIsFocused: jest.fn(() => true),
  useRouter: () => mockRouter,
}));
jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/sync/SyncProvider', () => ({ useSync: jest.fn() }));

const read = jest.fn<Promise<LocalDive[]>, []>();
const countChanges = jest.fn<Promise<LocalChanges>, []>();
const readUnlistedChanges = jest.fn<Promise<UnlistedChange[]>, []>();
const readLostChanges = jest.fn<Promise<LostChange[]>, []>();
const readMergedSites = jest.fn<Promise<MergedSite[]>, []>();
/** What the diver writes on. */
let device: MemoryLocalStore;
const readConflict = jest.fn<Promise<LocalConflict | null>, [string]>();
const refresh = jest.fn<Promise<void>, []>();
let announceQueued: jest.SpiedFunction<
  typeof AccessibilityInfo.announceForAccessibilityWithOptions
>;
let announce: jest.SpiedFunction<typeof AccessibilityInfo.announceForAccessibility>;

const UP_TO_DATE: Sync = {
  isRunning: false,
  receivedDives: 0,
  hasLog: true,
  lastPulledAt: new Date().toISOString(),
  issue: null,
  refresh,
  sendLocalWrite: jest.fn(),
};

const session: Session = {
  status: 'signed-in',
  me: meResponse(),
  store: { transaction: jest.fn() },
  localWrites: { transaction: (work) => device.transaction(work) },
  logbook: {
    read,
    countChanges,
    readSites: jest.fn(),
    readLevels: jest.fn(),
    readUnlistedChanges,
    readLostChanges,
    readMergedSites,
    readConflict,
  },
  drafts: { load: jest.fn(), save: jest.fn(), clear: () => Promise.resolve() },
  downloadMark: { read: jest.fn(), write: jest.fn() },
  countUnsynced: () => Promise.resolve(0),
  check: jest.fn(),
  requireStep: jest.fn(),
  grantConsent: jest.fn(),
  onUnauthenticated: jest.fn(),
  signIn: jest.fn(),
  signOut: jest.fn(),
  signOutEverywhere: jest.fn(),
  deleteAccount: jest.fn(),
  eraseDevice: jest.fn(),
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
      { ...syncBuddy('b1', { firstName: 'Lucas', lastName: 'Bernard' }), level: null },
      { ...syncBuddy('b2', { firstName: 'Inès', lastName: 'Moreau' }), level: null },
    ],
    diverLevel: null,
    missingBuddyIds: [],
    unsent: null,
    toFix: null,
    isServed: true,
  },
  {
    number: 2,
    event: syncEvent('e2', 's2', { startedAt: '2026-04-08T10:05:00+02:00' }),
    participation: syncParticipation('p2', 'e2', { maxDepthM: 18.6, durationMin: 52 }),
    site: syncSite('s2', { name: 'La Bibliothèque', region: 'Corse' }),
    buddies: [],
    diverLevel: null,
    missingBuddyIds: [],
    unsent: null,
    toFix: null,
    isServed: true,
  },
  {
    number: 1,
    event: syncEvent('e1', 's3', { startedAt: '2026-03-22T10:05:00+01:00' }),
    participation: syncParticipation('p1', 'e1', { maxDepthM: 30.8, durationMin: 41 }),
    site: syncSite('s3', { name: 'Épave du Donator' }),
    buddies: [],
    diverLevel: null,
    missingBuddyIds: [],
    unsent: null,
    toFix: null,
    isServed: true,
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
    <DiveNoticeProvider>
      <LogbookScreen />
    </DiveNoticeProvider>
  </QueryClientProvider>
);
/** Where the screen readers are sent, by name. */
function followFocus(): (string | undefined)[] {
  const names: (string | undefined)[] = [];
  jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation((node) => {
    if (!('props' in node)) return;
    const { accessibilityLabel, children } = node.props as {
      accessibilityLabel?: string;
      children?: unknown;
    };
    names.push(accessibilityLabel ?? (typeof children === 'string' ? children : undefined));
  });
  return names;
}
function withSync(change: Partial<Sync>): void {
  jest.mocked(useSync).mockReturnValue({ ...UP_TO_DATE, ...change });
}

beforeEach(() => {
  jest.clearAllMocks();
  queryClient.clear();
  jest.mocked(useIsFocused).mockReturnValue(true);
  announceQueued = jest
    .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
    .mockImplementation(() => undefined);
  announce = jest
    .spyOn(AccessibilityInfo, 'announceForAccessibility')
    .mockImplementation(() => undefined);
  jest.mocked(useSession).mockReturnValue(session);
  withSync({});
  read.mockResolvedValue(DIVES);
  readUnlistedChanges.mockResolvedValue([]);
  readLostChanges.mockResolvedValue([]);
  readMergedSites.mockResolvedValue([]);
  device = createMemoryLocalStore();
  countChanges.mockResolvedValue({ waiting: 0, blocked: 0 });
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

  it('opens a dive, and offers nothing that does not work yet', async () => {
    await render(page());
    await userEvent.setup().press(await screen.findByRole('button', { name: /^Plongée 2,/ }));

    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: '/dives/[id]',
      params: { id: 'e2' },
    });
    expect(screen.queryByRole('button', { name: /nouvelle plongée/i })).not.toBeOnTheScreen();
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

  it('keeps « Réessayer » in place while the sync runs, for the screen readers on it', async () => {
    withSync({ issue: 'unreachable' });
    const { rerender } = await render(page());
    await screen.findByText('La Bibliothèque');
    const retry = () => screen.queryByRole('button', { name: 'Réessayer la synchronisation' });
    await userEvent.setup().press(screen.getByRole('button', { name: /Réessayer la sync/ }));

    withSync({ isRunning: true });
    await rerender(page());
    expect(retry()).toBeDisabled();

    withSync({});
    await rerender(page());
    expect(retry()).toBeNull();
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

    expect(announce.mock.calls).toEqual([['Synchronisation en cours']]);
    expect(announceQueued).toHaveBeenLastCalledWith('À jour', { queue: true });
  });

  it('says what a requested sync has left to send', async () => {
    countChanges.mockResolvedValue({ waiting: 0, blocked: 1 });
    let finish: () => void = () => undefined;
    refresh.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { rerender } = await render(page());
    await screen.findByText('La Bibliothèque');
    await act(() => pullToRefresh());
    withSync({ isRunning: true });
    await rerender(page());
    withSync({});
    await rerender(page());
    await act(() => finish());

    expect(announceQueued).toHaveBeenLastCalledWith('1 modification bloquée', { queue: true });
  });

  it('marks the dives the server does not have as they are', async () => {
    countChanges.mockResolvedValue({ waiting: 3, blocked: 2 });
    const [first, second, third] = DIVES;
    if (!first || !second || !third) throw new Error('three dives');
    read.mockResolvedValue([
      { ...first, unsent: 'waiting' },
      { ...second, unsent: 'to-fix' },
      { ...third, unsent: 'refused' },
    ]);
    await render(page());

    expect(
      await screen.findByLabelText(
        '3 modifications en attente, 2 bloquées, voir le détail de la synchronisation',
      ),
    ).toHaveTextContent('3 en attente·2 bloquées');
    expect(
      screen.getByLabelText(/^Plongée 3, .*, en attente de synchronisation$/),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Plongée 2, .*, à corriger$/)).toHaveTextContent(/À corriger$/);
    expect(screen.getByLabelText(/^Plongée 1, .*, refusée$/)).toHaveTextContent(/Refusée$/);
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

describe('the search (screen 11)', () => {
  const searchFor = async (text: string) => {
    const user = userEvent.setup();
    await user.press(await screen.findByLabelText('Rechercher : site, plongeur, note'));
    await user.type(screen.getByLabelText('Rechercher'), text);
    return user;
  };

  it('finds the dives by site, place, diver or note, whatever the accents', async () => {
    await render(page());
    const user = await searchFor('epave');

    expect(screen.getByText('1 plongée trouvée')).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Plongée 1,/)).toBeOnTheScreen();
    expect(screen.queryByLabelText(/^Plongée 3,/)).not.toBeOnTheScreen();

    await user.clear(screen.getByLabelText('Rechercher'));
    await user.type(screen.getByLabelText('Rechercher'), 'moreau');
    expect(screen.getByLabelText(/^Plongée 3,/)).toBeOnTheScreen();
  });

  it('takes the place of the header, and gives everything back when closed', async () => {
    await render(page());
    const user = await searchFor('epave');
    expect(jest.mocked(Stack.Screen).mock.lastCall?.[0]).toMatchObject({
      options: { headerShown: false },
    });

    await user.press(screen.getByRole('button', { name: 'Fermer la recherche' }));

    expect(jest.mocked(Stack.Screen).mock.lastCall?.[0]).toMatchObject({
      options: { headerShown: true },
    });
    expect(screen.getByLabelText('3 plongées, 2 heures 21 minutes')).toBeOnTheScreen();
  });

  it('is left by the back button of Android, not the app', async () => {
    const listen = jest.spyOn(BackHandler, 'addEventListener');
    await render(page());
    await searchFor('epave');
    const onBack = listen.mock.lastCall?.[1] ?? (() => false);

    let isHandled: unknown;
    await act(() => {
      isHandled = Reflect.apply(onBack, undefined, []);
    });

    expect(isHandled).toBe(true);
    expect(screen.queryByLabelText('Rechercher')).not.toBeOnTheScreen();
    listen.mockRestore();
  });

  it('leaves the back button to the other tab while this one is hidden', async () => {
    jest.mocked(useIsFocused).mockReturnValue(false);
    const listen = jest.spyOn(BackHandler, 'addEventListener');
    await render(page());
    await searchFor('epave');

    expect(listen).not.toHaveBeenCalled();
    listen.mockRestore();
    jest.mocked(useIsFocused).mockReturnValue(true);
  });

  it('says how many dives it found once the typing pauses', async () => {
    jest.useFakeTimers();
    await render(page());
    await searchFor('pointe');
    announceQueued.mockClear();

    await act(() => jest.advanceTimersByTime(ANNOUNCEMENT_DELAY_MS));

    expect(announceQueued.mock.calls).toEqual([['1 plongée trouvée', { queue: true }]]);
    jest.useRealTimers();
  });

  it('offers to drop the search that finds nothing', async () => {
    await render(page());
    const user = await searchFor('zzz');
    expect(screen.getByRole('header', { name: 'Aucune plongée trouvée' })).toBeOnTheScreen();

    const focused = followFocus();
    await user.press(screen.getByRole('button', { name: 'Retirer la recherche · 3 plongées' }));
    expect(focused).toEqual(['3 plongées, 2 heures 21 minutes']);

    expect(screen.getByText('La Bibliothèque')).toBeOnTheScreen();
  });
});

describe('the filters (screens 12 and 13)', () => {
  const openSheet = async (name = 'Filtres') => {
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name }));
    return user;
  };

  it('applies the draft of the sheet only with its button', async () => {
    await render(page());
    const user = await openSheet('Région');
    await user.press(screen.getByRole('button', { name: 'Corse, 2 plongées' }));
    expect(screen.getByRole('button', { name: 'Corse, 2 plongées' })).toBeSelected();
    expect(screen.getByLabelText(/^Plongée 1,/)).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Afficher 2 plongées' }));

    expect(screen.queryByText('Filtres et tri')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText(/^Plongée 1,/)).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Filtres, 1 actif' })).toBeOnTheScreen();

    const focused = followFocus();
    announceQueued.mockClear();
    await user.press(screen.getByRole('button', { name: 'Retirer le filtre Région : Corse' }));
    expect(focused).toEqual(['3 plongées, 2 heures 21 minutes']);
    // The count has the focus: not said twice.
    await act(
      () => new Promise<void>((resolve) => setTimeout(resolve, ANNOUNCEMENT_DELAY_MS + 100)),
    );
    expect(announceQueued).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Plongée 1,/)).toBeOnTheScreen();
  });

  it('drops the draft of a closed sheet', async () => {
    await render(page());
    const user = await openSheet();
    await user.press(screen.getByRole('button', { name: 'Corse, 2 plongées' }));
    await user.press(screen.getByRole('button', { name: 'Fermer' }));

    expect(screen.getByRole('button', { name: 'Filtres' })).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Plongée 1,/)).toBeOnTheScreen();
  });

  it('clears the draft with « Réinitialiser »', async () => {
    await render(page());
    const user = await openSheet();
    await user.press(screen.getByRole('button', { name: 'Lucas Bernard, 1 plongée' }));
    expect(screen.getByRole('button', { name: 'Afficher 1 plongée' })).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Réinitialiser' }));

    expect(screen.getByRole('button', { name: 'Afficher 3 plongées' })).toBeOnTheScreen();
  });

  it('suggests removing the filter that hides the most dives', async () => {
    await render(page());
    const user = await openSheet();
    await user.press(screen.getByRole('button', { name: 'Corse, 2 plongées' }));
    await user.press(screen.getByRole('button', { name: 'Nitrox' }));
    await user.press(screen.getByRole('button', { name: 'Afficher 0 plongée' }));

    expect(
      screen.getByText('Sans le filtre « Gaz : Nitrox », tu en retrouves 2.'),
    ).toBeOnTheScreen();
    const focused = followFocus();
    await user.press(screen.getByRole('button', { name: 'Tout réinitialiser' }));
    expect(focused).toEqual(['3 plongées, 2 heures 21 minutes']);

    expect(screen.getByLabelText('3 plongées, 2 heures 21 minutes')).toBeOnTheScreen();
  });

  it('sorts by depth: no months, the year in each date', async () => {
    await render(page());
    const user = await openSheet('Trier : plus récentes');
    await user.press(screen.getByRole('button', { name: 'Plus profondes' }));
    await user.press(screen.getByRole('button', { name: 'Afficher 3 plongées' }));

    const list = within(screen.getByTestId('logbook'));
    const cards = list.getAllByLabelText(/^Plongée \d/);
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveAccessibleName(/^Plongée 3, jeudi 9 avril 2026,/);
    expect(cards[1]).toHaveAccessibleName(/^Plongée 1, dimanche 22 mars 2026,/);
    expect(cards[2]).toHaveAccessibleName(/^Plongée 2, mercredi 8 avril 2026,/);
    expect(list.queryByRole('header')).not.toBeOnTheScreen();
    expect(list.getByText('n° 3 · 09 avr. 2026')).toBeOnTheScreen();
  });

  it('keeps « la plus profonde » for the record of the log, not of the selection', async () => {
    await render(page());
    const user = await openSheet();
    // The record, 32.4 m, goes out of a selection of 30 m at most.
    for (let bound = 60; bound > 30; bound -= 5) {
      await fireEvent(screen.getByLabelText('Profondeur max, maximum'), 'accessibilityAction', {
        nativeEvent: { actionName: 'decrement' },
      });
    }
    await user.press(screen.getByRole('button', { name: 'Afficher 1 plongée' }));

    expect(
      screen.getByRole('button', { name: 'Retirer le filtre Profondeur : ≤ 30 m' }),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Plongée 2,/)).toBeOnTheScreen();
    expect(screen.queryByLabelText(/la plus profonde/)).not.toBeOnTheScreen();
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
  ).toEqual([
    ['local', 'logbook', DIVER_ID],
    ['local', 'changes', DIVER_ID],
    ['local', 'lost-changes', DIVER_ID],
    ['local', 'merged-sites', DIVER_ID],
  ]);
});

describe('a new dive', () => {
  /** What the system draws at the end of the header of iOS. */
  const headerItems = () => {
    const { options } = jest.mocked(Stack.Screen).mock.lastCall?.[0] ?? {};
    return typeof options === 'object' ? (options.unstable_headerRightItems?.({}) ?? []) : [];
  };

  it('is opened from the header', async () => {
    await render(page());
    await screen.findByLabelText('3 plongées, 2 heures 21 minutes');

    const [add] = headerItems();
    expect(add).toMatchObject({ type: 'button', accessibilityLabel: 'Nouvelle plongée' });
    if (add?.type === 'button') add.onPress();
    expect(mockRouter.navigate).toHaveBeenCalledWith('/dives/new');
  });

  it('is opened on Android from a button that TalkBack reads before the list', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const { root } = await render(<NewDiveFab onPress={jest.fn()} />);

    // Android sorts what overlaps by its left edge, then by its top: just above the list.
    expect(root).toHaveStyle({ left: 0, top: -StyleSheet.hairlineWidth, bottom: 0 });
    expect(root).toHaveProp('pointerEvents', 'box-none');
    expect(screen.getByRole('button', { name: 'Nouvelle plongée' })).toBeOnTheScreen();
    jest.restoreAllMocks();
  });

  it('is opened from an empty log, which has no other button (screen 14)', async () => {
    read.mockResolvedValue([]);
    await render(page());

    expect(
      await screen.findByText('Ajoute ta première plongée. Pas besoin de réseau.'),
    ).toBeOnTheScreen();
    expect(headerItems()).toEqual([]);
    await userEvent.press(screen.getByRole('button', { name: 'Enregistrer ma première plongée' }));
    expect(mockRouter.navigate).toHaveBeenCalledWith('/dives/new');
  });
});

describe('the details of the sync (screen 61)', () => {
  const [last, middle, first] = DIVES as [LocalDive, LocalDive, LocalDive];
  const openDetails = async () => {
    await render(page());
    await userEvent
      .setup()
      .press(
        await screen.findByRole('button', { name: /, voir le détail de la synchronisation$/ }),
      );
  };

  it('lists what is blocked, with what to do about it, and what waits', async () => {
    read.mockResolvedValue([
      { ...last, unsent: 'waiting', isServed: false },
      { ...middle, unsent: 'refused' },
      {
        ...first,
        unsent: 'to-fix',
        toFix: { team: 'Un membre de la palanquée n’existe plus : retire-le.' },
      },
    ]);
    const unlisted = { startedAt: '2026-02-01T10:00:00+01:00', siteName: 'Les Moines' };
    readUnlistedChanges.mockResolvedValue([
      { ...unlisted, id: 'gone', state: 'waiting', isDeletion: true },
      { ...unlisted, id: 'kept', state: 'refused', isDeletion: true },
    ]);
    countChanges.mockResolvedValue({ waiting: 2, blocked: 3 });
    withSync({ lastPulledAt: new Date(Date.now() - 12 * 60_000).toISOString() });
    await openDetails();

    expect(await screen.findByLabelText('Bloquées, 3')).toBeOnTheScreen();
    expect(screen.getByLabelText('En attente, 2')).toBeOnTheScreen();
    expect(screen.getByText('Dernière synchronisation : il y a 12 min')).toBeOnTheScreen();
    for (const name of [
      'Plongée 3, Pointe de la Revellata, nouvelle plongée',
      'Plongée du dimanche 1 février 2026, Les Moines, suppression',
      /^Plongée 1, Épave du Donator, À corriger\. Un membre/,
      /^Plongée 2, La Bibliothèque, Refusée par le serveur\./,
      /^Plongée du dimanche 1 février 2026, Les Moines, Suppression refusée par le serveur\./,
    ]) {
      expect(screen.getByLabelText(name)).toBeOnTheScreen();
    }

    await userEvent.setup().press(screen.getByRole('button', { name: 'Corriger la plongée 1' }));
    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: '/dives/[id]/edit',
      params: { id: 'e1' },
    });
    expect(screen.queryByLabelText('Bloquées, 3')).not.toBeOnTheScreen();
  });

  it('asks before giving a refused change up, and stays open', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    read.mockResolvedValue([{ ...last, unsent: 'refused' }]);
    countChanges.mockResolvedValue({ waiting: 0, blocked: 1 });
    await openDetails();
    await userEvent
      .setup()
      .press(screen.getByRole('button', { name: 'Abandonner cette modification, plongée 3' }));

    expect(alert.mock.lastCall?.[0]).toBe('Abandonner cette modification ?');
    expect(screen.getByLabelText('Bloquées, 1')).toBeOnTheScreen();
    expect(mockRouter.navigate).not.toHaveBeenCalled();

    const focused = followFocus();
    announceQueued.mockImplementation((text) => void focused.push(text));
    await act(async () => {
      alert.mock.lastCall?.[2]?.find(({ text }) => text === 'Abandonner')?.onPress?.();
      await new Promise(setImmediate);
    });
    // The link goes with the change: from the title of the sheet.
    expect(focused).toEqual(['Synchronisation', 'Modification abandonnée']);
    announceQueued.mockImplementation(() => undefined);
  });

  it('opens the dive when the sheet has nothing better to offer', async () => {
    read.mockResolvedValue([{ ...last, unsent: 'refused', isServed: false }]);
    countChanges.mockResolvedValue({ waiting: 0, blocked: 1 });
    await openDetails();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Voir la plongée 3' }));

    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: '/dives/[id]',
      params: { id: 'e3' },
    });
  });

  it('compares the two versions of a dive changed elsewhere, and comes back', async () => {
    read.mockResolvedValue([{ ...last, unsent: 'changed-elsewhere' }]);
    readConflict.mockResolvedValue({ mine: null, writtenAt: null, givenLevels: [] });
    countChanges.mockResolvedValue({ waiting: 0, blocked: 1 });
    const speakFrom = jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation(() => undefined);
    await openDetails();
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Choisir une version, plongée 3' }));

    expect(
      await screen.findByRole('header', { name: 'Deux versions différentes' }),
    ).toBeOnTheScreen();
    expect(speakFrom).toHaveBeenCalledTimes(1);
    await user.press(screen.getByRole('button', { name: 'Fermer, décider plus tard' }));
    expect(speakFrom).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText('Bloquées, 1')).toBeOnTheScreen();
  });

  it('syncs now, and says it is busy meanwhile', async () => {
    const { rerender } = await render(page());
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: /^À jour, / }));
    await user.press(screen.getByRole('button', { name: 'Synchroniser maintenant' }));
    expect(refresh).toHaveBeenCalledTimes(1);

    withSync({ isRunning: true });
    await rerender(page());
    expect(
      screen.getByRole('button', { name: 'Synchroniser maintenant' }),
    ).toHaveAccessibilityValue({
      text: 'en cours',
    });
  });

  it('says why it cannot sync, and offers it only when it may work', async () => {
    withSync({ issue: 'client-outdated' });
    await render(page());
    await userEvent.setup().press(await screen.findByRole('button', { name: 'J’ai compris' }));
    await userEvent.setup().press(
      await screen.findByRole('button', {
        name: 'Échec de la synchronisation, voir le détail',
      }),
    );

    expect(screen.getAllByText(APP_OUTDATED).length).toBeGreaterThan(1);
    expect(screen.queryByRole('button', { name: 'Synchroniser maintenant' })).toBeNull();
  });

  it('says that some changes cannot be read, and shows the others', async () => {
    readUnlistedChanges.mockRejectedValue(new MalformedLocalRowError('change'));
    read.mockResolvedValue([{ ...last, unsent: 'waiting' }]);
    countChanges.mockResolvedValue({ waiting: 2, blocked: 0 });
    await openDetails();

    expect(
      await screen.findByText('Certaines modifications n’ont pas pu être lues.'),
    ).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Plongée 3, Pointe de la Revellata, modification'),
    ).toBeOnTheScreen();
  });
});

describe('a change lost with its dive (screen 63)', () => {
  const LOST: LostChange = {
    id: 'gone',
    reason: 'deleted-elsewhere',
    isDeletion: false,
    startedAt: '2025-10-12T10:00:00+02:00',
    siteName: 'Épave du Rubis',
    writtenAt: 1000,
  };

  it('is told once, and stays until read', async () => {
    device = createMemoryLocalStore({
      conflictDrafts: [
        {
          id: 'gone',
          change: diveChange('gone', 's1', T1),
          reason: 'stale-restore',
          current: null,
          writtenAt: 1000,
        },
      ],
    });
    readLostChanges.mockResolvedValue([LOST]);
    // Under another screen: shown, not said yet.
    jest.mocked(useIsFocused).mockReturnValue(false);
    const { rerender } = await render(page());

    expect(await screen.findByText('Plongée supprimée ailleurs')).toBeOnTheScreen();
    expect(announceQueued).not.toHaveBeenCalled();
    jest.mocked(useIsFocused).mockReturnValue(true);
    await rerender(page());
    // Gone during a search, then back.
    await userEvent.setup().press(screen.getByRole('button', { name: /^Rechercher : / }));
    expect(screen.queryByText('Plongée supprimée ailleurs')).toBeNull();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Fermer la recherche' }));
    const said = announceQueued.mock.calls.filter(([text]) =>
      text.startsWith('Plongée supprimée ailleurs. Épave du Rubis, 12 octobre 2025.'),
    );
    expect(said).toHaveLength(1);
    // Nothing is blocked: there is nothing left to do.
    expect(screen.getByRole('button', { name: /^À jour/ })).toBeOnTheScreen();

    await userEvent.setup().press(screen.getByRole('button', { name: 'J’ai compris' }));
    expect(device.snapshot().conflictDrafts.size).toBe(0);
    expect(UP_TO_DATE.sendLocalWrite).toHaveBeenCalledTimes(1);
  });

  it('leads from a notice read to the one left, then to the log', async () => {
    const other: LostChange = { ...LOST, id: 'other', siteName: 'Les Moines' };
    readLostChanges.mockResolvedValue([LOST, other]);
    const { rerender } = await render(page());
    await screen.findByText(/^Les Moines/);
    const events = jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation(() => undefined);
    events.mockClear();
    const [first] = screen.getAllByRole('button', { name: 'J’ai compris' });
    if (first !== undefined) await userEvent.setup().press(first);
    expect(events).toHaveBeenCalledTimes(1);
    expect(events.mock.lastCall?.[0]).toMatchObject({ props: { accessible: true } });

    readLostChanges.mockResolvedValue([other]);
    await act(() => queryClient.invalidateQueries());
    await rerender(page());
    const focused = followFocus();
    await userEvent.setup().press(await screen.findByRole('button', { name: 'J’ai compris' }));
    expect(focused).toEqual(['3 plongées, 2 heures 21 minutes']);
  });

  it('stays when it could not be removed', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    readLostChanges.mockResolvedValue([LOST]);
    await render(page());
    await screen.findByText('Plongée supprimée ailleurs');
    jest.spyOn(device, 'transaction').mockRejectedValue(new Error('disk full'));
    await userEvent.setup().press(screen.getByRole('button', { name: 'J’ai compris' }));

    expect(alert.mock.lastCall?.[0]).toBe('L’avis n’a pas pu être retiré');
    expect(screen.getByText('Plongée supprimée ailleurs')).toBeOnTheScreen();
  });
});

it('tells a site merged on the web, until read (screen 63)', async () => {
  device = createMemoryLocalStore();
  await device.transaction((tx) =>
    tx.putSiteMerge({ id: 'old', name: 'Revellata', intoId: 'kept' }),
  );
  readMergedSites.mockResolvedValue([
    {
      id: 'old',
      name: 'Revellata',
      into: { id: 'kept', name: 'Pointe de la Revellata' },
      hasDives: true,
    },
  ]);
  await render(page());

  expect(await screen.findByText('Site fusionné')).toBeOnTheScreen();
  expect(announceQueued).toHaveBeenCalledWith(
    'Site fusionné. Le site Revellata a été fusionné avec Pointe de la Revellata sur le web. Tes plongées y sont déjà rattachées.',
    { queue: true },
  );
  const user = userEvent.setup();
  await user.press(screen.getByRole('button', { name: 'Voir le site, Pointe de la Revellata' }));
  expect(mockRouter.navigate).toHaveBeenCalledWith({
    pathname: '/dives/sites/[id]',
    params: { id: 'kept' },
  });
  expect(device.snapshot().siteMerges).toHaveLength(1);

  await user.press(screen.getByRole('button', { name: 'J’ai compris' }));
  expect(device.snapshot().siteMerges).toEqual([]);
  expect(UP_TO_DATE.sendLocalWrite).toHaveBeenCalledTimes(1);
});

describe('an app too old to sync (screen 64)', () => {
  it('says what is kept, once, then leaves the log readable', async () => {
    const speakFrom = jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation(() => undefined);
    speakFrom.mockClear();
    withSync({ isRunning: true });
    countChanges.mockResolvedValue({ waiting: 2, blocked: 1 });
    const { rerender } = await render(page());
    withSync({ issue: 'client-outdated' });
    await rerender(page());

    expect(await screen.findByRole('header', { name: 'Mets l’app à jour' })).toBeOnTheScreen();
    // Its title is read, and nothing else over it.
    expect(speakFrom).toHaveBeenCalledTimes(1);
    expect(announce).not.toHaveBeenCalled();
    expect(
      await screen.findByText(`${APP_OUTDATED} Tes 3 modifications sont gardées sur l’appareil.`),
    ).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'J’ai compris' }));
    expect(await screen.findByLabelText(/^Plongée 3, /)).toBeOnTheScreen();

    // Another cycle finds the same.
    withSync({ isRunning: true });
    await rerender(page());
    withSync({ issue: 'client-outdated' });
    await rerender(page());
    expect(screen.queryByText('Mets l’app à jour')).not.toBeOnTheScreen();
  });

  it('is all there is before the log was ever downloaded', async () => {
    withSync({ issue: 'client-outdated', hasLog: false, lastPulledAt: null });
    await render(page());
    expect(screen.getByRole('header', { name: 'Mets l’app à jour' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
  });
});
