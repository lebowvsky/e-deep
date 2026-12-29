import {
  createMemoryLocalStore,
  syncLevel,
  syncSite,
  validValues,
  type MemoryLocalStore,
} from '@e-deep/client/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { Stack, usePreventRemove } from 'expo-router';
import {
  AccessibilityInfo,
  Alert,
  AppState,
  Keyboard,
  Platform,
  type KeyboardEvent,
} from 'react-native';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';
import { meResponse } from '@/features/auth/testing/sessionFixtures';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import { ConnectionClosingError } from '@/shared/lib/db/transaction';
import { NEW_DIVE_DRAFT, type FormDrafts } from '@/shared/lib/localStore/formDrafts';
import type { LocalDive } from '@/shared/lib/localStore/logbook';
import { queryClient } from '@/shared/lib/query/queryClient';

import { DiveNoticeProvider, DiveNoticeToast } from '../../DiveNotice';
import { ANNOUNCEMENT_DELAY_MS } from '../../hooks/useCountAnnouncement';
import { LOCAL_DIVES } from '../../testing/localDives';
import { DRAFT_DELAY_MS } from '../useDiveForm';
import { NewDiveScreen } from './NewDiveScreen';

jest.mock('react-native-safe-area-context', () => {
  const { default: mock }: { default: object } = jest.requireActual(
    'react-native-safe-area-context/jest/mock',
  );
  return mock;
});
const mockRouter = { dismissTo: jest.fn() };
const mockAllowLeaving = jest.fn();
jest.mock('expo-router', () => ({
  Stack: { Screen: jest.fn(() => null) },
  usePreventRemove: jest.fn(() => mockAllowLeaving),
  useRouter: () => mockRouter,
}));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 100 }));
jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/sync/SyncProvider', () => ({ useSync: jest.fn() }));
// The wheel is the system's: only what it is given and gives back matters.
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { __esModule: true, default: View, DateTimePickerAndroid: {} };
});

const NOW = new Date(2026, 3, 10, 10, 42);
const read = jest.fn<Promise<LocalDive[]>, []>();
const drafts: jest.Mocked<FormDrafts> = { load: jest.fn(), save: jest.fn(), clear: jest.fn() };
const sendLocalWrite = jest.fn<Promise<void>, []>();
const SYNC: Sync = {
  isRunning: false,
  receivedDives: 0,
  hasLog: true,
  lastPulledAt: null,
  issue: null,
  refresh: jest.fn(),
  sendLocalWrite,
};
const SITES = [
  syncSite('s1', { name: 'Pointe de la Revellata', locality: 'Calvi', region: 'Corse' }),
  syncSite('s2', { name: 'La Bibliothèque', region: 'Corse' }),
];
let device: MemoryLocalStore;
const profile = meResponse();
const session: Session = {
  status: 'signed-in',
  me: { ...profile, diver: { ...profile.diver, level: { agency: 'FFESSM', code: 'N2' } } },
  store: { transaction: jest.fn() },
  localWrites: { transaction: (work) => device.transaction(work) },
  logbook: {
    read,
    countChanges: jest.fn(),
    readSites: () => Promise.resolve(SITES),
    readLevels: () => Promise.resolve([syncLevel('l-n2', { code: 'N2', agency: 'FFESSM' })]),
  },
  drafts,
  downloadMark: { read: jest.fn(), write: jest.fn() },
  countUnsynced: () => Promise.resolve(0),
  check: jest.fn(),
  onUnauthenticated: jest.fn(),
  signIn: jest.fn(),
  signOut: jest.fn(),
  eraseDevice: jest.fn(),
  retry: jest.fn(),
};

let alert: jest.SpiedFunction<typeof Alert.alert>;
let announce: jest.SpiedFunction<typeof AccessibilityInfo.announceForAccessibilityWithOptions>;
let speakFrom: jest.SpiedFunction<typeof AccessibilityInfo.sendAccessibilityEvent>;
let announceNow: jest.SpiedFunction<typeof AccessibilityInfo.announceForAccessibility>;
let user: ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  queryClient.clear();
  device = createMemoryLocalStore({ tables: { sites: SITES } });
  jest.mocked(useSession).mockReturnValue(session);
  jest.mocked(useSync).mockReturnValue(SYNC);
  read.mockResolvedValue(LOCAL_DIVES);
  drafts.load.mockResolvedValue(null);
  drafts.save.mockResolvedValue(undefined);
  drafts.clear.mockResolvedValue(undefined);
  sendLocalWrite.mockResolvedValue(undefined);
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  announce = jest
    .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
    .mockImplementation(() => undefined);
  speakFrom = jest
    .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
    .mockImplementation(() => undefined);
  announceNow = jest
    .spyOn(AccessibilityInfo, 'announceForAccessibility')
    .mockImplementation(() => undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function open(): Promise<void> {
  await render(
    <QueryClientProvider client={queryClient}>
      <DiveNoticeProvider>
        <NewDiveScreen />
        <DiveNoticeToast kind="saved" />
      </DiveNoticeProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole('header', { name: 'L’essentiel' });
}
const openWithDraft = (changes: Parameters<typeof validValues>[0] = {}) => {
  drafts.load.mockResolvedValue({
    values: validValues({ site: { id: 's1', name: 'Pointe de la Revellata' }, ...changes }),
    ids: { eventId: 'E-NEW', newSiteId: 'S-NEW' },
    savedAt: NOW.getTime(),
  });
  return open();
};
const field = (name: string | RegExp) => screen.getByRole('button', { name });
const input = (name: RegExp) => screen.getByLabelText(name);
const press = (name: string | RegExp) => user.press(field(name));
const save = () => press('Enregistrer la plongée');
/** Turns the wheel of iOS. */
const turnTo = (hours: number, minutes: number) =>
  fireEvent(
    screen.getByTestId('moment-wheel'),
    'valueChange',
    {},
    new Date(2026, 0, 15, hours, minutes),
  );
const chooseInAlert = (label: string) =>
  act(async () => {
    alert.mock.lastCall?.[2]?.find(({ text }) => text === label)?.onPress?.();
    await Promise.resolve();
  });

describe('the empty form (screen 30)', () => {
  it('says each field, what it asks for and what it is', async () => {
    await open();

    for (const spoken of [
      'Site, obligatoire, aucun choix',
      'Date, obligatoire, vendredi 10 avril 2026',
      'Immersion, obligatoire, à remplir',
      'Sortie, obligatoire, à remplir',
    ]) {
      expect(field(spoken)).toBeOnTheScreen();
    }
    expect(input(/^Durée, en minutes, Calculée depuis les heures, modifiable$/)).toBeOnTheScreen();
    expect(input(/^Profondeur max, en mètres, obligatoire$/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Numéro 4, calculé selon la date')).toBeOnTheScreen();
    expect(screen.queryByText(/Brouillon/)).not.toBeOnTheScreen();
  });

  it('shows nothing to fill while the draft is being read', async () => {
    let answer: (draft: null) => void = () => undefined;
    drafts.load.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await render(
      <QueryClientProvider client={queryClient}>
        <DiveNoticeProvider>
          <NewDiveScreen />
        </DiveNoticeProvider>
      </QueryClientProvider>,
    );
    await screen.findByRole('button', { name: 'Enregistrer la plongée' });
    expect(screen.queryByRole('header', { name: 'L’essentiel' })).not.toBeOnTheScreen();

    await act(async () => {
      answer(null);
      await Promise.resolve();
    });
    expect(screen.getByRole('header', { name: 'L’essentiel' })).toBeOnTheScreen();
  });
});

describe('the times (screen 35)', () => {
  it('computes the duration from both, and says it once the picker is closed', async () => {
    await open();
    await press(/^Immersion/);
    expect(screen.getByRole('header', { name: 'Heure d’immersion' })).toBeOnTheScreen();
    // The panel takes the place of the bar.
    expect(screen.queryByRole('button', { name: 'Enregistrer la plongée' })).not.toBeOnTheScreen();
    await turnTo(10, 5);
    await press('OK');
    await press(/^Sortie/);
    await turnTo(10, 49);
    expect(announce).not.toHaveBeenCalled();
    await press('OK');

    expect(field('Sortie, obligatoire, 10 heures 49')).toBeOnTheScreen();
    expect(input(/^Durée/)).toHaveProp('value', '44');
    expect(announce).toHaveBeenCalledWith('Durée, 44 minutes', { queue: true });
  });

  it('keeps the time shown when it is accepted as it is', async () => {
    await open();
    await press(/^Immersion/);
    await press('OK');

    expect(field('Immersion, obligatoire, 10 heures')).toBeOnTheScreen();
  });

  it('says an exit before the immersion on closing the picker', async () => {
    await openWithDraft();
    await press(/^Sortie/);
    await turnTo(9, 30);
    await press('OK');

    expect(field(/^Sortie, obligatoire, 9 heures 30, erreur, la sortie/)).toBeOnTheScreen();
  });
});

describe('the numbers (screen 31)', () => {
  it('moves from one to the next over the keyboard, and hides the bar meanwhile', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    await open();
    await fireEvent(input(/^Durée/), 'focus');

    expect(field('Champ précédent')).toBeDisabled();
    expect(field('Champ suivant')).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Enregistrer la plongée' })).not.toBeOnTheScreen();
    await press('OK, fermer le clavier');
    expect(dismiss).toHaveBeenCalled();
  });

  it('leaves the field when Android closes the keyboard', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    const listen = jest.spyOn(Keyboard, 'addListener');
    await open();
    const hidden: KeyboardEvent = {
      duration: 0,
      easing: 'keyboard',
      endCoordinates: { screenX: 0, screenY: 0, width: 0, height: 0 },
    };
    await act(() => {
      for (const [event, listener] of listen.mock.calls) {
        if (event === 'keyboardDidHide') listener(hidden);
      }
    });

    expect(dismiss).toHaveBeenCalled();
  });

  it('warns about the depth on leaving it, without blocking', async () => {
    await openWithDraft();
    await fireEvent(input(/^Profondeur max/), 'focus');
    await fireEvent.changeText(input(/^Profondeur max/), '41');
    expect(announce).not.toHaveBeenCalled();
    await fireEvent(input(/^Profondeur max/), 'blur');

    expect(announce).toHaveBeenCalledWith(
      expect.stringMatching(/^Profondeur max, 41 mètres, attention, /),
      { queue: true },
    );
    expect(input(/^Profondeur max, en mètres, obligatoire, attention, /)).toBeOnTheScreen();
  });
});

describe('the site (screens 32 and 33)', () => {
  it('finds one of the log, and gives its place', async () => {
    await open();
    await press(/^Site/);
    expect(field('La Bibliothèque, Corse, 1 plongée')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Rechercher un site'), 'revel');
    expect(screen.queryByText('La Bibliothèque')).not.toBeOnTheScreen();
    await act(() => jest.advanceTimersByTime(ANNOUNCEMENT_DELAY_MS));
    expect(announceNow).toHaveBeenCalledWith('1 site trouvé');
    await press(/^Pointe de la Revellata/);

    expect(field('Site, obligatoire, Pointe de la Revellata, Calvi, Corse')).toBeOnTheScreen();
  });

  it('does not create a site that has the very name of another', async () => {
    await open();
    await press(/^Site/);
    await fireEvent.changeText(screen.getByLabelText('Rechercher un site'), 'la bibliotheque');

    expect(screen.queryByRole('button', { name: /^Créer/ })).not.toBeOnTheScreen();
  });

  it('creates one, from what was searched and the place of the latest dive', async () => {
    await open();
    await press(/^Site/);
    await fireEvent.changeText(screen.getByLabelText('Rechercher un site'), 'sec du nord');
    await press('Créer le site Sec du nord');

    expect(screen.getByRole('header', { name: 'Nouveau site' })).toBeOnTheScreen();
    expect(input(/^Région, Comme ta dernière plongée, modifiable$/)).toHaveProp(
      'value',
      'Calvi · Corse',
    );
    await user.press(screen.getByText('Sec'));
    await press('Créer');

    expect(field(/^Site, obligatoire, Sec du nord/)).toBeOnTheScreen();
    expect(device.snapshot().tables.sites.size).toBe(SITES.length);
  });

  it('asks for a name', async () => {
    await open();
    await press(/^Site/);
    await press('Créer un site');
    await press('Créer');

    expect(input(/^Nom, obligatoire, erreur, donne un nom au site\.$/)).toBeOnTheScreen();
  });
});

describe('saving', () => {
  it('writes the dive on the device, sends it, forgets the draft and shows the dive', async () => {
    // A day of its own: its rank in the log does not depend on the time zone.
    await openWithDraft({ date: '2026-04-10' });
    await save();

    const { tables, outbox } = device.snapshot();
    expect([...tables.events.values()]).toHaveLength(1);
    expect([...tables.participations.values()][0]).toMatchObject({
      maxDepthM: 18,
      durationMin: 44,
      certificationLevelId: 'l-n2',
    });
    expect(outbox).toHaveLength(1);
    expect(sendLocalWrite).toHaveBeenCalledTimes(1);
    expect(drafts.clear).toHaveBeenCalledWith(NEW_DIVE_DRAFT);
    expect(mockAllowLeaving).toHaveBeenCalled();
    expect(mockRouter.dismissTo).toHaveBeenCalledWith({
      pathname: '/dives/[id]',
      params: { id: 'E-NEW' },
    });
    expect(await screen.findByText('Plongée n° 4 enregistrée')).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledWith('Plongée 4 enregistrée', { queue: true });
  });

  it('saves a new site with its dive, in one entry of the outbox', async () => {
    await openWithDraft({
      site: {
        id: null,
        name: 'Sec du nord',
        details: {
          locality: 'Calvi',
          region: 'Corse',
          area: null,
          latitude: null,
          longitude: null,
          type: 'sec',
        },
      },
    });
    await save();

    const { tables, outbox } = device.snapshot();
    expect([...tables.sites.values()].map(({ name }) => name)).toContain('Sec du nord');
    expect(outbox).toHaveLength(1);
  });

  it('lists what to fix, with a way to each field, and writes nothing (screen 36)', async () => {
    await openWithDraft({ site: { id: null, name: '' }, maxDepthM: '' });
    await save();

    expect(screen.getByText('2 champs à corriger')).toBeOnTheScreen();
    expect(speakFrom).toHaveBeenLastCalledWith(expect.anything(), 'focus');
    expect(field(/^Site, obligatoire, aucun choix, erreur, /)).toBeOnTheScreen();
    expect(device.snapshot().tables.events.size).toBe(0);
    await press('Profondeur max');
    expect(input(/^Profondeur max/)).toBeOnTheScreen();
  });

  it('writes once for two presses', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const transaction = jest.fn<Promise<void>, []>(() => held);
    jest.mocked(useSession).mockReturnValue({
      ...session,
      localWrites: {
        transaction: async (work) => {
          await transaction();
          return device.transaction(work);
        },
      },
    });
    await openWithDraft();
    await save();
    // The one of the header is never disabled.
    const { options } = jest.mocked(Stack.Screen).mock.lastCall?.[0] ?? {};
    const [item] =
      typeof options === 'object' ? (options.unstable_headerRightItems?.({}) ?? []) : [];
    await act(async () => {
      if (item?.type === 'button') item.onPress();
      release();
      await held;
    });

    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['says so', new Error('disk full'), 1],
    ['stays silent when the session is ending', new ConnectionClosingError(), 0],
  ])('keeps the entry and its draft after a failure, and %s', async (_case, error, alerts) => {
    jest.mocked(useSession).mockReturnValue({
      ...session,
      localWrites: { transaction: () => Promise.reject(error) },
    });
    await openWithDraft();
    await save();

    expect(alert).toHaveBeenCalledTimes(alerts);
    expect(drafts.clear).not.toHaveBeenCalled();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    expect(field('Enregistrer la plongée')).toBeEnabled();
  });
});

describe('the draft', () => {
  it('is written after a pause, and its time shown', async () => {
    await open();
    await fireEvent.changeText(input(/^Profondeur max/), '18');
    expect(drafts.save).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTime(DRAFT_DELAY_MS));

    expect(drafts.save).toHaveBeenCalledTimes(1);
    expect(drafts.save.mock.lastCall?.[1].values.maxDepthM).toBe('18');
    expect(
      screen.getByLabelText('Brouillon enregistré sur l’appareil à 10 heures 42'),
    ).toBeOnTheScreen();
  });

  it('is written at once when the app leaves the foreground', async () => {
    const listen = jest.spyOn(AppState, 'addEventListener');
    await open();
    await fireEvent.changeText(input(/^Profondeur max/), '18');
    await act(() => {
      for (const [, listener] of listen.mock.calls) listener('background');
    });

    expect(drafts.save).toHaveBeenCalledTimes(1);
  });

  it('is resumed', async () => {
    await openWithDraft();

    expect(field(/^Site, obligatoire, Pointe de la Revellata/)).toBeOnTheScreen();
    expect(drafts.save).not.toHaveBeenCalled();
  });
});

describe('leaving (screen 38)', () => {
  const repeat = jest.fn();
  /** What the navigator does when the diver leaves. */
  const leave = () =>
    act(() => {
      jest
        .mocked(usePreventRemove)
        .mock.lastCall?.[1]?.({ data: { action: { type: 'POP' } }, repeat });
    });
  const isHeld = () => jest.mocked(usePreventRemove).mock.lastCall?.[0];

  it('is free while nothing is entered', async () => {
    await open();
    expect(isHeld()).toBe(false);
  });

  it('asks first, then deletes the draft', async () => {
    await openWithDraft();
    expect(isHeld()).toBe(true);
    await leave();
    expect(alert).toHaveBeenCalledWith(
      'Quitter sans enregistrer ?',
      'Ta saisie et son brouillon seront supprimés.',
      expect.anything(),
      expect.anything(),
    );
    expect(repeat).not.toHaveBeenCalled();
    await chooseInAlert('Quitter');

    expect(drafts.clear).toHaveBeenCalledWith(NEW_DIVE_DRAFT);
    expect(isHeld()).toBe(false);
    expect(repeat).toHaveBeenCalledTimes(1);
  });

  it('keeps everything on « Rester »', async () => {
    await openWithDraft();
    await leave();
    await chooseInAlert('Rester');

    expect(drafts.clear).not.toHaveBeenCalled();
    expect(repeat).not.toHaveBeenCalled();
  });
});
