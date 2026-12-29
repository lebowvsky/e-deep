import {
  createMemoryLocalStore,
  diveChange,
  diveDeleteChange,
  syncDiveWrite,
  syncSite,
  T1,
  type MemoryLocalStore,
} from '@e-deep/client/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { Stack, type NativeStackNavigationOptions } from 'expo-router';
import { AccessibilityInfo, Alert } from 'react-native';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';
import { meResponse } from '@/features/auth/testing/sessionFixtures';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import type { OutboxServerCopy } from '@e-deep/client/sync';
import type { SyncChange } from '@e-deep/shared';
import type { FormDrafts } from '@/shared/lib/localStore/formDrafts';
import type { LocalChanges, LocalConflict, LocalDive } from '@/shared/lib/localStore/logbook';
import { MalformedLocalRowError } from '@/shared/lib/localStore/rows';
import { ConnectionClosingError } from '@/shared/lib/db/transaction';
import { queryClient } from '@/shared/lib/query/queryClient';

import { DiveNoticeProvider, DiveNoticeToast } from '../../DiveNotice';
import type { LogTab } from '../../logRoutes';
import { FULL_DIVE, LOCAL_DIVES } from '../../testing/localDives';
import { DiveDetailScreen } from './DiveDetailScreen';

const mockRouter = {
  navigate: jest.fn(),
  replace: jest.fn(),
  push: jest.fn(),
  dismissTo: jest.fn(),
};
jest.mock('expo-router', () => ({
  Stack: { Screen: jest.fn(() => null) },
  useIsFocused: () => true,
  useRouter: () => mockRouter,
}));
jest.mock('react-native-safe-area-context', () => {
  const { default: mock }: { default: object } = jest.requireActual(
    'react-native-safe-area-context/jest/mock',
  );
  return mock;
});
jest.mock('@maplibre/maplibre-react-native', (): object =>
  jest.requireActual('@/shared/ui/map/testing/maplibre'),
);
jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/sync/SyncProvider', () => ({ useSync: jest.fn() }));

const read = jest.fn<Promise<LocalDive[]>, []>();
const readConflict = jest.fn<Promise<LocalConflict | null>, [string]>();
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
const drafts: jest.Mocked<FormDrafts> = { load: jest.fn(), save: jest.fn(), clear: jest.fn() };
let alert: jest.SpiedFunction<typeof Alert.alert>;
/** Holds the dive e3, as the server has it. */
let device: MemoryLocalStore;
const session: Session = {
  status: 'signed-in',
  me: meResponse(),
  store: { transaction: jest.fn() },
  localWrites: { transaction: (work) => device.transaction(work) },
  logbook: {
    read,
    countChanges,
    readSites: jest.fn(),
    readLevels: () => Promise.resolve([]),
    readUnlistedChanges: jest.fn(),
    readLostChanges: jest.fn(),
    readMergedSites: jest.fn(),
    readConflict,
  },
  drafts,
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

const show = (id: string, tab: LogTab = 'dives') =>
  render(
    <QueryClientProvider client={queryClient}>
      <DiveNoticeProvider>
        <DiveDetailScreen id={id} tab={tab} />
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
  const item = menuItems().at(-1);
  if (item?.type === 'action') item.onPress();
  await answer(button);
}
/** Presses `button` in the system alert. */
async function answer(button: string): Promise<void> {
  const pressed = alert.mock.lastCall?.[2]?.find(({ text }) => text === button);
  await act(async () => {
    pressed?.onPress?.();
    await Promise.resolve();
  });
}

const nameOf = (node: object) =>
  'props' in node ? (node.props as { accessibilityLabel: string }).accessibilityLabel : '';
const served = jest.spyOn(globalThis, 'fetch');

beforeEach(() => {
  jest.clearAllMocks();
  // No network: the page says everything without its map.
  served.mockRejectedValue(new TypeError('Network request failed'));
  device = createMemoryLocalStore({
    tables: { events: [FULL_DIVE.event], participations: [FULL_DIVE.participation] },
  });
  queryClient.clear();
  jest.mocked(useSession).mockReturnValue(session);
  jest.mocked(useSync).mockReturnValue(SYNC);
  read.mockResolvedValue(LOCAL_DIVES);
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  countChanges.mockResolvedValue({ waiting: 0, blocked: 0 });
  drafts.clear.mockResolvedValue(undefined);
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

it('offers to edit and delete, and nothing to complete in a full dive', async () => {
  await show('e3');
  await screen.findByRole('header', { name: 'Déroulé' });

  expect(
    screen.getAllByRole('button').map(({ props }) => String(props.accessibilityLabel)),
  ).toEqual(['Plongée précédente, 2, La Bibliothèque', 'Plongée suivante, aucune']);
  expect(menuItems().map(({ label }) => label)).toEqual(['Modifier', 'Supprimer']);

  const [edit] = menuItems();
  if (edit?.type === 'action') edit.onPress();
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: '/dives/[id]/edit',
    params: { id: 'e3', tab: 'dives' },
  });
});

it('leads to the section to complete (screen 21)', async () => {
  await show('e2');
  const user = userEvent.setup();
  await screen.findByRole('header', { name: 'Déroulé' });

  expect(screen.getAllByRole('button', { name: /Compléter/ })).toHaveLength(4);
  await user.press(screen.getByRole('button', { name: 'Compléter les conditions' }));

  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: '/dives/[id]/edit',
    params: { id: 'e2', tab: 'dives', section: 'conditions' },
  });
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

describe('a dive the server refused (screen 23)', () => {
  const GONE = 'Un membre de la palanquée n’existe plus : retire-le ou choisis-en un autre.';

  it('says what to fix, and leads to the form', async () => {
    read.mockResolvedValue([{ ...FULL_DIVE, unsent: 'to-fix', toFix: { team: GONE } }]);
    await show('e3');
    const user = userEvent.setup();
    expect(await screen.findByText(`${GONE} Ta saisie est gardée.`)).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Corriger' }));

    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/dives/[id]/edit',
      params: { id: 'e3', tab: 'dives' },
    });
  });

  /** The dive with a depth of 12 m, refused. */
  async function refuseChange(
    serverCopy: OutboxServerCopy = {
      kind: 'dive',
      event: FULL_DIVE.event,
      participation: FULL_DIVE.participation,
    },
  ) {
    const participation = { ...FULL_DIVE.participation, maxDepthM: 12 };
    await device.transaction(async (tx) => {
      const seq = await tx.putOutbox({
        id: 'e3',
        change: diveDeleteChange('e3', T1),
        serverCopy,
        sent: true,
        deleteAfterCreation: false,
      });
      await tx.markOutboxBlocked('e3', seq, { kind: 'failed', code: 'identifier-conflict' });
      await tx.upsert('participations', participation);
    });
    read.mockResolvedValue([{ ...FULL_DIVE, participation, unsent: 'refused' }]);
  }

  it('only lets a refused change be abandoned: the version of the server comes back', async () => {
    await refuseChange();
    await show('e3');
    const user = userEvent.setup();
    const abandon = await screen.findByRole('button', { name: 'Abandonner cette modification' });
    expect(menuItems().map(({ label }) => label)).toEqual(['Supprimer']);

    await user.press(abandon);
    expect(alert).toHaveBeenCalledWith(
      'Abandonner cette modification ?',
      'La version du serveur remplacera la tienne.',
      expect.anything(),
      { cancelable: true },
    );
    await answer('Annuler');
    expect(device.snapshot().outbox).toHaveLength(1);

    const said: string[] = [];
    jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation((node) => void said.push(nameOf(node)));
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation((text) => void said.push(text));
    await answer('Abandonner');
    // The link is gone: from the title, then the outcome.
    expect(said).toEqual([expect.stringMatching(/^Plongée 3, /), 'Modification abandonnée']);
    const { outbox, tables } = device.snapshot();
    expect(outbox).toEqual([]);
    expect(tables.participations.get('p3')).toEqual(FULL_DIVE.participation);
    expect(drafts.clear).toHaveBeenCalledWith('e3');
    expect(SYNC.sendLocalWrite).toHaveBeenCalledTimes(1);
  });

  it('says when the version of the server is still to come', async () => {
    await refuseChange({ kind: 'unknown' });
    await show('e3');
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Abandonner cette modification' }));
    await answer('Abandonner');

    expect(alert).toHaveBeenLastCalledWith(
      'Modification abandonnée',
      'La version du serveur reviendra à la prochaine synchronisation.',
    );
  });

  it('says that abandoning failed', async () => {
    await refuseChange();
    await show('e3');
    const user = userEvent.setup();
    jest.spyOn(device, 'transaction').mockRejectedValue(new Error('disk full'));
    await user.press(await screen.findByRole('button', { name: 'Abandonner cette modification' }));
    await answer('Abandonner');

    expect(alert).toHaveBeenLastCalledWith(
      'L’abandon n’a pas abouti',
      'Ta modification est toujours là. Réessaie.',
    );
  });

  it('offers no version to come back to for a dive only this phone has', async () => {
    read.mockResolvedValue([{ ...FULL_DIVE, unsent: 'refused', isServed: false }]);
    await show('e3');

    expect(await screen.findByText(/Elle n’est que sur ce téléphone/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Abandonner/ })).not.toBeOnTheScreen();
    expect(menuItems().map(({ label }) => label)).toEqual(['Modifier', 'Supprimer']);
  });
});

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
    // The changes being typed are health data too.
    expect(drafts.clear).toHaveBeenCalledWith('e3');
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

describe('a dive changed elsewhere (screen 62)', () => {
  const { event, participation } = FULL_DIVE;
  /** The version of this device, built on an older one of the server. */
  const change = diveChange('e3', event.siteId, T1, {
    participation: { ...syncDiveWrite('e3', 's1', T1).participation, maxDepthM: 28.6 },
  });
  const inConflict = (draft: SyncChange) => {
    device = createMemoryLocalStore({
      tables: { events: [event], participations: [participation] },
      conflictDrafts: [
        {
          id: 'e3',
          change: draft,
          reason: 'conflict',
          current: { kind: 'dive', event, participation },
          writtenAt: null,
        },
      ],
    });
    read.mockResolvedValue([{ ...FULL_DIVE, unsent: 'changed-elsewhere' }]);
  };
  const compare = async () => {
    await show('e3');
    await userEvent
      .setup()
      .press(await screen.findByRole('button', { name: 'Choisir une version' }));
    await screen.findByText('Rien n’est perdu tant que tu n’as pas choisi.');
  };
  const press = (name: string) => userEvent.setup().press(screen.getByRole('button', { name }));
  const mine: LocalDive = {
    ...FULL_DIVE,
    participation: { ...participation, maxDepthM: 28.6, notes: 'Un congre dans la cale.' },
  };

  it('shows only what differs, on both sides', async () => {
    inConflict(change);
    const at = new Date();
    at.setHours(0, 5, 0, 0);
    readConflict.mockResolvedValue({ mine, writtenAt: at.getTime(), givenLevels: [] });
    await compare();

    expect(
      screen.getByRole('header', { name: 'Ma version, modifiée aujourd’hui à 0 heure 5' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('header', { name: /^Version du serveur, modifiée / }),
    ).toBeOnTheScreen();
    const [theirs, own] = [
      screen.getAllByLabelText(/^Profondeur max, 32,4 mètres$/),
      screen.getAllByLabelText(/^Profondeur max, 28,6 mètres$/),
    ];
    expect([theirs.length, own.length]).toEqual([1, 1]);
    expect(screen.getByLabelText('Notes, Un congre dans la cale.')).toBeOnTheScreen();
  });

  it('reapplies the version of this device', async () => {
    inConflict(change);
    readConflict.mockResolvedValue({ mine, writtenAt: null, givenLevels: [] });
    await compare();
    await press('Réappliquer ma version');

    const { outbox, conflictDrafts, tables } = device.snapshot();
    expect(outbox).toHaveLength(1);
    expect(conflictDrafts.size).toBe(0);
    expect([...tables.participations.values()]).toMatchObject([{ maxDepthM: 28.6 }]);
    expect(SYNC.sendLocalWrite).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Deux versions différentes')).not.toBeOnTheScreen();
  });

  it('keeps the version of the server', async () => {
    inConflict(change);
    readConflict.mockResolvedValue({ mine, writtenAt: null, givenLevels: [] });
    await compare();
    await press('Garder la version du serveur');

    const { outbox, conflictDrafts, tables } = device.snapshot();
    expect([outbox.length, conflictDrafts.size]).toEqual([0, 0]);
    expect([...tables.participations.values()]).toEqual([participation]);
  });

  it('deletes the dive all the same, and goes back to the log', async () => {
    inConflict(diveDeleteChange('e3', T1));
    readConflict.mockResolvedValue({ mine: null, writtenAt: null, givenLevels: [] });
    await compare();
    expect(screen.getByRole('header', { name: 'Ma version' })).toBeOnTheScreen();
    expect(screen.getByText('Plongée supprimée')).toBeOnTheScreen();
    await press('Supprimer quand même');

    expect(device.snapshot().tables.events.size).toBe(0);
    expect(mockRouter.dismissTo).toHaveBeenCalledWith('/dives');
    expect(screen.getByText('Plongée n° 3 supprimée')).toBeOnTheScreen();
  });

  it('says when the choice could not be written, and loses nothing', async () => {
    inConflict(change);
    readConflict.mockResolvedValue({ mine, writtenAt: null, givenLevels: [] });
    await compare();
    const write = jest.spyOn(device, 'transaction').mockRejectedValue(new Error('disk full'));
    await press('Réappliquer ma version');
    write.mockRestore();

    expect(alert.mock.lastCall?.[0]).toBe('Ton choix n’a pas abouti');
    expect(device.snapshot().conflictDrafts.size).toBe(1);
    expect(screen.getByText('Deux versions différentes')).toBeOnTheScreen();
  });
  it('does nothing, and says so, when the versions have changed since', async () => {
    inConflict(change);
    readConflict.mockResolvedValue({ mine, writtenAt: 1000, givenLevels: [] });
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await compare();
    await press('Réappliquer ma version');

    expect(announce).toHaveBeenLastCalledWith('Les versions ont changé, rien n’a été fait');
    expect(device.snapshot().outbox).toEqual([]);
    expect(screen.getByText('Deux versions différentes')).toBeOnTheScreen();
  });
});

describe('the site of the dive', () => {
  it.each([
    ['dives', '/dives/sites/[id]'],
    ['sites', '/sites/[id]'],
  ] as const)('opens from its title, in the stack of the tab (%s)', async (tab, pathname) => {
    await show('e3', tab);
    const heading = await screen.findByRole('header', {
      name: 'Plongée 3, Pointe de la Revellata',
    });
    expect(heading).toHaveProp('accessibilityHint', 'Ouvre la fiche du site');
    await userEvent.press(heading);
    expect(mockRouter.navigate).toHaveBeenCalledWith({ pathname, params: { id: 's1' } });
  });

  it('is shown on a map', async () => {
    served.mockResolvedValue(
      new Response(
        JSON.stringify({
          version: 8,
          glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
          sources: {
            openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
          },
          layers: [{ id: 'background', type: 'background' }],
        }),
      ),
    );
    const site = syncSite('s1', { latitude: 42.585, longitude: 8.723 });
    read.mockResolvedValue([{ ...FULL_DIVE, site }]);
    await show('e3');
    expect(await screen.findByRole('image', { name: 'Carte, position du site' })).toBeOnTheScreen();
  });

  it('opens from its card too', async () => {
    await show('e3');
    await userEvent.press(
      await screen.findByRole('link', { name: 'Pointe de la Revellata, Calvi, Corse' }),
    );
    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: '/dives/sites/[id]',
      params: { id: 's1' },
    });
  });

  it('opens nothing while the device does not hold it', async () => {
    read.mockResolvedValue([{ ...FULL_DIVE, site: null }]);
    await show('e3');
    const heading = await screen.findByRole('header', { name: 'Plongée 3, Site à synchroniser' });
    await userEvent.press(heading);
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });
});

describe('a dive opened from its site', () => {
  it('leads back to the sites once deleted', async () => {
    await show('e3', 'sites');
    await screen.findByRole('header', { name: 'Plongée 3, Pointe de la Revellata' });
    await chooseDelete('Supprimer');
    await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith('/sites'));
  });

  it('leads back to the sites when it does not exist any more', async () => {
    await show('gone', 'sites');
    await userEvent.press(await screen.findByRole('button', { name: 'Retour aux sites' }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith('/sites');
  });

  it('opens its neighbour in the same tab', async () => {
    await show('e3', 'sites');
    await userEvent.press(await screen.findByRole('button', { name: /^Plongée précédente/ }));
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: '/sites/dives/[id]',
      params: { id: 'e2' },
    });
  });
});
