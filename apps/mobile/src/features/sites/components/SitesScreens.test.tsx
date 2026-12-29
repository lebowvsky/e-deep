import { syncSite } from '@e-deep/client/testing';
import type { SyncSiteRecord } from '@e-deep/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { useIsFocused } from 'expo-router';
import type { ReactNode } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';
import { meResponse } from '@/features/auth/testing/sessionFixtures';
import { DiveNoticeProvider } from '@/features/dives/DiveNotice';
import { LOCAL_DIVES } from '@/features/dives/testing/localDives';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import type { LocalDive } from '@/shared/lib/localStore/logbook';
import { LOCAL_DATA, queryClient } from '@/shared/lib/query/queryClient';
import { clearMapCache } from '@/shared/lib/mapCache';
import { cameraMoves, OfflineManager } from '@/shared/ui/map/testing/maplibre';
import { theme } from '@/theme/theme';

import { SiteDetailScreen } from './SiteDetailScreen';
import { SitesScreen } from './SitesScreen';

const mockRouter = { navigate: jest.fn(), dismissTo: jest.fn() };
jest.mock('@maplibre/maplibre-react-native', (): object =>
  jest.requireActual('@/shared/ui/map/testing/maplibre'),
);
jest.mock('expo-router', () => ({
  Stack: { Screen: jest.fn(() => null) },
  useIsFocused: jest.fn(() => true),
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
const readSites = jest.fn<Promise<SyncSiteRecord[]>, []>();
const session: Session = {
  status: 'signed-in',
  me: meResponse(),
  store: { transaction: jest.fn() },
  localWrites: { transaction: jest.fn() },
  logbook: {
    read,
    readSites,
    countChanges: jest.fn(),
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
  signIn: jest.fn(),
  signOut: jest.fn(),
  signOutEverywhere: jest.fn(),
  deleteAccount: jest.fn(),
  eraseDevice: jest.fn(),
  retry: jest.fn(),
};
const SYNC: Sync = {
  isRunning: false,
  receivedDives: 0,
  hasLog: true,
  lastPulledAt: null,
  issue: null,
  refresh: jest.fn(),
  sendLocalWrite: jest.fn(),
};
const CORSE = { locality: 'Calvi', region: 'Corse' };
const NOWHERE = { latitude: null, longitude: null };
const SITES = [
  syncSite('s1', {
    name: 'Pointe de la Revellata',
    ...CORSE,
    latitude: 42.585,
    longitude: 8.723,
    type: 'tombant',
    depthMinM: 15,
    depthMaxM: 60,
    accessNotes: 'Mise à l’eau en bateau depuis Calvi.',
  }),
  syncSite('s2', { name: 'La Bibliothèque', locality: null, region: null, ...NOWHERE }),
  syncSite('s3', {
    name: 'Grotte de la Revellata',
    ...CORSE,
    ...NOWHERE,
    type: 'grotte',
    depthMinM: null,
    depthMaxM: null,
    accessNotes: null,
  }),
];

const BASEMAP = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  layers: [{ id: 'background', type: 'background' }],
};

const served = jest.spyOn(globalThis, 'fetch');
const answer = (body: unknown, ok = true) =>
  served.mockResolvedValue(new Response(JSON.stringify(body), { status: ok ? 200 : 503 }));

const show = (content: ReactNode) =>
  render(
    <QueryClientProvider client={queryClient}>
      <DiveNoticeProvider>{content}</DiveNoticeProvider>
    </QueryClientProvider>,
  );
const rows = () =>
  screen
    .queryAllByRole('button', { name: /plongées?$/ })
    .map(({ props }: { props: { accessibilityLabel?: string } }) => props.accessibilityLabel);

beforeEach(() => {
  jest.clearAllMocks();
  queryClient.clear();
  jest.mocked(useIsFocused).mockReturnValue(true);
  jest.mocked(useSession).mockReturnValue(session);
  jest.mocked(useSync).mockReturnValue(SYNC);
  read.mockResolvedValue(LOCAL_DIVES);
  readSites.mockResolvedValue(SITES);
  answer(BASEMAP);
});

/** The tab opens on the map. */
async function showList() {
  await show(<SitesScreen />);
  await userEvent.press(await screen.findByRole('button', { name: 'Liste' }));
}

describe('the list of the sites (screen 43)', () => {
  it('lists every site under its region, dived or not', async () => {
    await showList();

    expect(await screen.findByLabelText('3 sites, 3 plongées')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Corse, 2 sites, 2 plongées' })).toBeOnTheScreen();
    expect(
      screen.getByRole('header', { name: 'Sans région, 1 site, 1 plongée' }),
    ).toBeOnTheScreen();
    expect(rows()).toEqual([
      'Pointe de la Revellata, Calvi, 2 plongées',
      'Grotte de la Revellata, position à préciser, aucune plongée',
      'La Bibliothèque, position à préciser, 1 plongée',
    ]);
  });

  it('does not repeat the title of a group made of a locality alone', async () => {
    readSites.mockResolvedValue([syncSite('s1', { locality: 'Calvi', region: null })]);
    await showList();
    expect(await screen.findByRole('header', { name: /^Calvi, 1 site/ })).toBeOnTheScreen();
    expect(screen.getAllByText('Calvi')).toHaveLength(1);
  });

  it('opens the page of a site', async () => {
    await showList();
    await userEvent.press(await screen.findByRole('button', { name: /^Pointe de la Revellata/ }));
    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: '/sites/[id]',
      params: { id: 's1' },
    });
  });

  it('searches by name or region, then comes back to the whole list', async () => {
    await showList();
    await userEvent.press(await screen.findByLabelText('Rechercher : nom du site ou région'));
    await fireEvent.changeText(screen.getByLabelText('Rechercher'), 'corse');
    expect(screen.getByText('2 sites trouvés')).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: /^Corse/ })).toBeNull();
    expect(rows()[0]).toBe('Pointe de la Revellata, Calvi, Corse, 2 plongées');

    await userEvent.press(screen.getByRole('button', { name: 'Fermer la recherche' }));
    expect(screen.getByLabelText('3 sites, 3 plongées')).toBeOnTheScreen();
  });

  it('says when nothing matches, with the way out', async () => {
    await showList();
    await userEvent.press(await screen.findByLabelText('Rechercher : nom du site ou région'));
    await fireEvent.changeText(screen.getByLabelText('Rechercher'), 'marseille');
    expect(screen.getByRole('header', { name: 'Aucun site trouvé' })).toBeOnTheScreen();
    expect(screen.getByText('Aucun de tes sites ne correspond à « marseille ».')).toBeOnTheScreen();

    await userEvent.press(screen.getAllByRole('button', { name: 'Effacer la recherche' })[1]!);
    expect(rows()).toHaveLength(3);
  });

  it('leads to the first dive when there is no site yet', async () => {
    read.mockResolvedValue([]);
    readSites.mockResolvedValue([]);
    await show(<SitesScreen />);
    expect(
      await screen.findByRole('header', { name: 'Aucun site pour l’instant' }),
    ).toBeOnTheScreen();
    await userEvent.press(screen.getByRole('button', { name: 'Enregistrer ma première plongée' }));
    expect(mockRouter.navigate).toHaveBeenCalledWith('/dives/new');
  });

  it('says that the device cannot read its data, and reads them again', async () => {
    readSites.mockRejectedValueOnce(new Error('unreadable'));
    await show(<SitesScreen />);
    await userEvent.press(await screen.findByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('button', { name: 'Carte' })).toBeOnTheScreen();
  });

  it('leaves the failure of the first download to the tab in front', async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    jest.mocked(useIsFocused).mockReturnValue(false);
    jest.mocked(useSync).mockReturnValue({ ...SYNC, hasLog: false, issue: 'unreachable' });
    await show(<SitesScreen />);
    expect(
      screen.getByRole('header', { name: 'Le téléchargement n’a pas abouti' }),
    ).toBeOnTheScreen();
    expect(announce).not.toHaveBeenCalled();
  });
});

/** The native map is hidden from the screen readers. */
const HIDDEN = { includeHiddenElements: true };

describe('the map of the sites (screens 40 to 42)', () => {
  const PLACED = [
    ...SITES,
    // A few hundred metres away: one bubble with s1 until zoomed in.
    syncSite('s4', { name: 'La Porteuse d’eau', ...CORSE, latitude: 42.583, longitude: 8.726 }),
    syncSite('s5', { name: 'Les Glénan', locality: null, latitude: 47.72, longitude: -4 }),
  ];

  const layOut = async () =>
    fireEvent(await screen.findByTestId('sites-map'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 393, height: 650 } },
    });
  async function showMap() {
    await show(<SitesScreen />);
    await layOut();
    await screen.findByTestId('map', HIDDEN);
  }
  const zoomTo = (zoom: number) =>
    fireEvent(screen.getByTestId('map', HIDDEN), 'regionDidChange', {
      nativeEvent: { center: [8.7245, 42.584], zoom },
    });
  /** As a screen reader does. */
  const activate = (name: RegExp) =>
    fireEvent(screen.getByRole('button', { name }), 'accessibilityTap');
  const markers = () =>
    screen
      .queryAllByRole('button', { name: /(plongées?|pour les voir)$/ })
      .map(({ props }: { props: { accessibilityLabel?: string } }) => props.accessibilityLabel);

  beforeEach(() => {
    readSites.mockResolvedValue(PLACED);
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });

  it('draws the placed sites from north to south, those too close as one bubble', async () => {
    await showMap();
    expect(markers()).toEqual(['Les Glénan, aucune plongée', '2 sites ici. Zoomer pour les voir']);
    expect(
      screen.getByRole('link', { name: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap' }),
    ).toBeOnTheScreen();

    // Close up, the screen readers are given what is in sight only.
    await zoomTo(15);
    expect(markers()).toEqual([
      'Pointe de la Revellata, 2 plongées',
      'La Porteuse d’eau, aucune plongée',
    ]);
  });

  it('zooms into a bubble, by the buttons, and back to every site', async () => {
    await showMap();
    await activate(/^2 sites ici/);
    const toBubble = cameraMoves.easeTo.mock.lastCall?.[0];
    expect(toBubble?.zoom).toBe(12);
    expect(toBubble?.center[1]).toBeCloseTo(42.584, 3);

    await userEvent.press(screen.getByRole('button', { name: 'Réduire la carte' }));
    expect(cameraMoves.easeTo.mock.lastCall?.[0]).toMatchObject({ zoom: 11 });
    await userEvent.press(screen.getByRole('button', { name: 'Agrandir la carte' }));
    expect(cameraMoves.easeTo.mock.lastCall?.[0]).toMatchObject({ zoom: 12 });
    await userEvent.press(screen.getByRole('button', { name: 'Voir tous mes sites' }));
    expect(cameraMoves.easeTo.mock.lastCall?.[0].zoom).toBeLessThan(6);
  });

  it('does not animate the map for a diver who reduces the animations', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await showMap();
    await userEvent.press(screen.getByRole('button', { name: 'Agrandir la carte' }));
    expect(cameraMoves.jumpTo).toHaveBeenCalled();
    expect(cameraMoves.easeTo).not.toHaveBeenCalled();
  });

  it('previews a site, folded then unfolded, and leads to its page and dives', async () => {
    await showMap();
    await zoomTo(15);
    await activate(/^Pointe de la Revellata/);
    expect(screen.getByRole('header', { name: 'Pointe de la Revellata' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Calvi, Corse')).toBeOnTheScreen();
    expect(screen.getByText('2 plongées ici')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: /^Pointe de la Revellata/, selected: true }),
    ).toBeOnTheScreen();
    await userEvent.press(screen.getByRole('button', { name: 'Voir la fiche' }));
    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: '/sites/[id]',
      params: { id: 's1' },
    });

    const handle = screen.getByRole('button', { name: 'Déplier l’aperçu' });
    expect(handle).toHaveAccessibilityValue({ text: 'réduit' });
    expect(handle).toHaveStyle({ minWidth: theme.hitTarget, minHeight: theme.hitTarget });
    await userEvent.press(handle);
    expect(screen.getByRole('button', { name: 'Replier l’aperçu' })).toHaveAccessibilityValue({
      text: 'développé',
    });
    expect(screen.getByLabelText('Plongées ici, 2, depuis mars 2026')).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Ta profondeur max ici, 32,4 mètres, 9 avril 2026'),
    ).toBeOnTheScreen();
    await userEvent.press(screen.getByRole('button', { name: /^Plongée 3/ }));
    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: '/sites/dives/[id]',
      params: { id: 'e3' },
    });

    await userEvent.press(screen.getByRole('button', { name: 'Fermer l’aperçu' }));
    expect(screen.queryByRole('button', { name: 'Voir la fiche' })).toBeNull();
    // The name stays beside its marker.
    expect(screen.getByText('Pointe de la Revellata', HIDDEN)).toBeOnTheScreen();
  });

  it('opens the preview at the touch of a marker', async () => {
    await showMap();
    await zoomTo(15);
    const [north] = screen.getAllByTestId('marker', HIDDEN);
    if (north !== undefined) await fireEvent(north, 'press');
    expect(screen.getByRole('header', { name: 'Les Glénan' })).toBeOnTheScreen();
  });

  it('closes the preview of a site that a sync takes away', async () => {
    await showMap();
    await zoomTo(15);
    await activate(/^La Porteuse/);
    readSites.mockResolvedValue(SITES);
    await act(() => queryClient.invalidateQueries({ queryKey: [LOCAL_DATA] }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Voir la fiche' })).toBeNull());
  });

  it.each([
    ['no network', () => served.mockRejectedValue(new TypeError('Network request failed'))],
    ['a failure of the server', () => answer({}, false)],
    ['another page than the style', () => answer({ version: 8, layers: [] })],
  ])('says that the map is unavailable, and leads to the list: %s', async (_case, fail) => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    fail();
    await show(<SitesScreen />);
    expect(await screen.findByRole('header', { name: 'Carte indisponible' })).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledWith('Carte indisponible');
    await userEvent.press(screen.getByRole('button', { name: 'Voir la liste' }));
    expect(screen.getByLabelText('5 sites, 3 plongées')).toBeOnTheScreen();

    // Shown again, the map tries again.
    answer(BASEMAP);
    await userEvent.press(screen.getByRole('button', { name: 'Carte' }));
    await layOut();
    expect(await screen.findByTestId('map', HIDDEN)).toBeOnTheScreen();
  });

  it('tries again by itself when the app comes back, and takes away a map that lost the network', async () => {
    const listen = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation(() => ({ remove: () => undefined }));
    const comeBack = () =>
      act(async () => {
        listen.mock.calls.forEach(([type, listener]) => {
          if (type === 'change') listener('active');
        });
        await Promise.resolve();
      });
    served.mockRejectedValue(new TypeError('Network request failed'));
    await show(<SitesScreen />);
    await screen.findByRole('header', { name: 'Carte indisponible' });

    answer(BASEMAP);
    await comeBack();
    await layOut();
    await screen.findByTestId('map', HIDDEN);

    // A recent answer is not asked for again.
    served.mockClear();
    await comeBack();
    expect(served).not.toHaveBeenCalled();

    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 6 * 60_000);
    served.mockRejectedValue(new TypeError('Network request failed'));
    await comeBack();
    now.mockRestore();
    expect(await screen.findByRole('header', { name: 'Carte indisponible' })).toBeOnTheScreen();
  });

  it('takes the map away before its tiles are deleted', async () => {
    await showMap();
    let cleared: Promise<void> | undefined;
    await act(async () => {
      cleared = clearMapCache();
      await Promise.resolve();
    });
    expect(screen.queryByTestId('map', HIDDEN)).toBeNull();
    expect(OfflineManager.resetDatabase).not.toHaveBeenCalled();
    await cleared;
    expect(OfflineManager.resetDatabase).toHaveBeenCalledTimes(1);
  });

  it('leaves the map where the diver moved it when a sync brings dives', async () => {
    await showMap();
    await zoomTo(15);
    await activate(/^Pointe de la Revellata/);
    const sheet = screen.getByRole('button', { name: 'Voir la fiche' });
    await fireEvent(sheet, 'layout', { nativeEvent: { layout: { height: 200 } } });
    await fireEvent(screen.getByTestId('map', HIDDEN), 'regionDidChange', {
      nativeEvent: { center: [0, 0], zoom: 15 },
    });
    cameraMoves.easeTo.mockClear();
    readSites.mockResolvedValue(PLACED.map((site) => ({ ...site })));
    await act(() => queryClient.invalidateQueries({ queryKey: [LOCAL_DATA] }));
    expect(cameraMoves.easeTo).not.toHaveBeenCalled();
  });

  it('says it too when the native map fails', async () => {
    await showMap();
    await fireEvent(screen.getByTestId('map', HIDDEN), 'didFailLoadingMap');
    expect(screen.getByRole('header', { name: 'Carte indisponible' })).toBeOnTheScreen();
  });

  it('asks nothing of the map server before the tab is opened', async () => {
    jest.mocked(useIsFocused).mockReturnValue(false);
    const { rerender } = await show(<SitesScreen />);
    await act(async () => {});
    expect(served).not.toHaveBeenCalled();

    jest.mocked(useIsFocused).mockReturnValue(true);
    await rerender(
      <QueryClientProvider client={queryClient}>
        <DiveNoticeProvider>
          <SitesScreen />
        </DiveNoticeProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByTestId('sites-map')).toBeOnTheScreen();
    expect(served).toHaveBeenCalledTimes(1);
  });

  it('asks nothing of the map server when no site has a position', async () => {
    readSites.mockResolvedValue(SITES.slice(1));
    await show(<SitesScreen />);
    expect(
      await screen.findByRole('header', { name: 'Aucun site sur la carte' }),
    ).toBeOnTheScreen();
    expect(served).not.toHaveBeenCalled();
  });
});

describe('the page of a site (screen 44)', () => {
  it('says everything about it', async () => {
    await show(<SiteDetailScreen id="s1" tab="sites" />);

    expect(await screen.findByRole('header', { name: 'Pointe de la Revellata' })).toBeOnTheScreen();
    expect(await screen.findByRole('image', { name: 'Carte, position du site' })).toBeOnTheScreen();
    for (const spoken of [
      'Calvi, Corse',
      'Plongées ici, 2, depuis mars 2026',
      'Ta profondeur max ici, 32,4 mètres, ton record personnel',
      '42,585 degrés nord, 8,723 degrés est',
      'Tes plongées ici, 2',
      'Plongée 3, 9 avril 2026, 32,4 mètres, 48 minutes',
      'Type, Tombant',
      'Profondeur, 15 à 60 mètres',
      'Localité, Calvi',
      'Région, Corse',
    ]) {
      expect(screen.getByLabelText(spoken)).toBeOnTheScreen();
    }
    expect(screen.getByText('Mise à l’eau en bateau depuis Calvi.')).toBeOnTheScreen();
    expect(screen.getByText('Pour modifier ce site, passe par le web.')).toBeOnTheScreen();
  });

  it('dates the deepest dive when it is not the record of the diver', async () => {
    await show(<SiteDetailScreen id="s2" tab="sites" />);
    expect(
      await screen.findByLabelText('Ta profondeur max ici, 18,6 mètres, 8 avril 2026'),
    ).toBeOnTheScreen();
  });

  it('explains a missing position, and a site never dived', async () => {
    await show(<SiteDetailScreen id="s3" tab="sites" />);
    expect(await screen.findByText('Position à préciser')).toBeOnTheScreen();
    expect(screen.getByText('Aucune plongée ici pour l’instant.')).toBeOnTheScreen();
    expect(screen.queryByText('Plongées ici')).toBeNull();
    expect(screen.queryByText('Accès et conseils')).toBeNull();
  });

  it.each([
    ['dives', '/dives/[id]', 'Retour au carnet', '/dives'],
    ['sites', '/sites/dives/[id]', 'Retour aux sites', '/sites'],
  ] as const)('stays in its tab (%s)', async (tab, pathname, back, home) => {
    const { unmount } = await show(<SiteDetailScreen id="s1" tab={tab} />);
    await userEvent.press(await screen.findByRole('button', { name: /^Plongée 3/ }));
    expect(mockRouter.navigate).toHaveBeenCalledWith({ pathname, params: { id: 'e3' } });
    await unmount();

    await show(<SiteDetailScreen id="gone" tab={tab} />);
    await userEvent.press(await screen.findByRole('button', { name: back }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith(home);
  });
});
