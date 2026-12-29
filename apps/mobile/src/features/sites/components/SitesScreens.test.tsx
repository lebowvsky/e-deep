import { syncSite } from '@e-deep/client/testing';
import type { SyncSiteRecord } from '@e-deep/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { useIsFocused } from 'expo-router';
import type { ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';
import { meResponse } from '@/features/auth/testing/sessionFixtures';
import { DiveNoticeProvider } from '@/features/dives/DiveNotice';
import { LOCAL_DIVES } from '@/features/dives/testing/localDives';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import type { LocalDive } from '@/shared/lib/localStore/logbook';
import { queryClient } from '@/shared/lib/query/queryClient';

import { SiteDetailScreen } from './SiteDetailScreen';
import { SitesScreen } from './SitesScreen';

const mockRouter = { navigate: jest.fn(), dismissTo: jest.fn() };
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
});

describe('the list of the sites (screen 43)', () => {
  it('lists every site under its region, dived or not', async () => {
    await show(<SitesScreen />);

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
    await show(<SitesScreen />);
    expect(await screen.findByRole('header', { name: /^Calvi, 1 site/ })).toBeOnTheScreen();
    expect(screen.getAllByText('Calvi')).toHaveLength(1);
  });

  it('opens the page of a site', async () => {
    await show(<SitesScreen />);
    await userEvent.press(await screen.findByRole('button', { name: /^Pointe de la Revellata/ }));
    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: '/sites/[id]',
      params: { id: 's1' },
    });
  });

  it('searches by name or region, then comes back to the whole list', async () => {
    await show(<SitesScreen />);
    await userEvent.press(await screen.findByLabelText('Rechercher : nom du site ou région'));
    await fireEvent.changeText(screen.getByLabelText('Rechercher'), 'corse');
    expect(screen.getByText('2 sites trouvés')).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: /^Corse/ })).toBeNull();
    expect(rows()[0]).toBe('Pointe de la Revellata, Calvi, Corse, 2 plongées');

    await userEvent.press(screen.getByRole('button', { name: 'Fermer la recherche' }));
    expect(screen.getByLabelText('3 sites, 3 plongées')).toBeOnTheScreen();
  });

  it('says when nothing matches, with the way out', async () => {
    await show(<SitesScreen />);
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
    expect(await screen.findByLabelText('3 sites, 3 plongées')).toBeOnTheScreen();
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

describe('the page of a site (screen 44)', () => {
  it('says everything about it', async () => {
    await show(<SiteDetailScreen id="s1" tab="sites" />);

    expect(await screen.findByRole('header', { name: 'Pointe de la Revellata' })).toBeOnTheScreen();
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
