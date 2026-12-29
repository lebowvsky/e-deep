import type { DiveFormSection, DiveFormValues } from '@e-deep/client/dive-form';
import { MISSING_MEMBER_MESSAGE } from '@e-deep/client/dive-form';
import {
  createMemoryLocalStore,
  syncBuddy,
  syncLevel,
  syncSite,
  T1,
  T2,
  type MemoryLocalStore,
} from '@e-deep/client/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { usePreventRemove } from 'expo-router';
import { AccessibilityInfo, Alert } from 'react-native';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';
import { meResponse } from '@/features/auth/testing/sessionFixtures';
import { useSync, type Sync } from '@/features/sync/SyncProvider';
import type { FormDrafts } from '@/shared/lib/localStore/formDrafts';
import type { LocalDive } from '@/shared/lib/localStore/logbook';
import { queryClient } from '@/shared/lib/query/queryClient';

import { DiveNoticeProvider, DiveNoticeToast } from '../../DiveNotice';
import type { LogTab } from '../../logRoutes';
import { FULL_DIVE, LOCAL_DIVES } from '../../testing/localDives';
import { DRAFT_DELAY_MS } from '../useDiveForm';
import { EditDiveScreen } from './EditDiveScreen';

jest.mock('react-native-safe-area-context', () => {
  const { default: mock }: { default: object } = jest.requireActual(
    'react-native-safe-area-context/jest/mock',
  );
  return mock;
});
const mockRouter = { dismissTo: jest.fn() };
jest.mock('expo-router', () => ({
  Stack: {
    Screen: jest.fn(({ options }: { options: { headerTitle: () => unknown } }) =>
      options.headerTitle(),
    ),
  },
  usePreventRemove: jest.fn(() => jest.fn()),
  useIsFocused: () => true,
  useRouter: () => mockRouter,
}));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 100 }));
jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/sync/SyncProvider', () => ({ useSync: jest.fn() }));
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { __esModule: true, default: View, DateTimePickerAndroid: {} };
});

const NOW = new Date(2026, 3, 10, 10, 42);
const read = jest.fn<Promise<LocalDive[]>, []>();
const drafts: jest.Mocked<FormDrafts> = { load: jest.fn(), save: jest.fn(), clear: jest.fn() };
const SYNC: Sync = {
  isRunning: false,
  receivedDives: 0,
  hasLog: true,
  lastPulledAt: null,
  issue: null,
  refresh: jest.fn(),
  sendLocalWrite: jest.fn(),
};
const SITES = [syncSite('s1', { name: 'Pointe de la Revellata' })];
/** Holds the dive e3, as the server has it. */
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
    readLevels: () => Promise.resolve([syncLevel('n2', { code: 'N2', agency: 'FFESSM' })]),
    readUnlistedChanges: jest.fn(),
    readLostChanges: jest.fn(),
    readMergedSites: jest.fn(),
    readConflict: jest.fn(),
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

let speakFrom: jest.SpiedFunction<typeof AccessibilityInfo.sendAccessibilityEvent>;
let user: ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  queryClient.clear();
  device = createMemoryLocalStore({
    tables: {
      sites: SITES,
      buddies: [syncBuddy('b1'), syncBuddy('b2')],
      events: [FULL_DIVE.event],
      participations: [FULL_DIVE.participation],
    },
  });
  jest.mocked(useSession).mockReturnValue(session);
  jest.mocked(useSync).mockReturnValue(SYNC);
  read.mockResolvedValue(LOCAL_DIVES);
  drafts.load.mockResolvedValue(null);
  drafts.save.mockResolvedValue(undefined);
  drafts.clear.mockResolvedValue(undefined);
  jest.mocked(SYNC.sendLocalWrite).mockResolvedValue(undefined);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest
    .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
    .mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  speakFrom = jest
    .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
    .mockImplementation(() => undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function open(id = 'e3', section?: DiveFormSection, tab: LogTab = 'dives'): Promise<void> {
  await render(
    <QueryClientProvider client={queryClient}>
      <DiveNoticeProvider>
        <EditDiveScreen id={id} section={section} tab={tab} />
        <DiveNoticeToast kind="saved" />
      </DiveNoticeProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole('header', { name: 'L’essentiel, section 1 sur 6' });
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => user.press(button(name));
const save = () => press('Enregistrer les modifications');
/** The dive as the outbox sends it. */
function sentDive() {
  const change = device.snapshot().outbox[0]?.change;
  if (change?.kind !== 'dive') throw new Error('No dive in the outbox');
  return change.record;
}
const type = async (label: RegExp, value: string) => {
  await fireEvent(screen.getByLabelText(label), 'focus');
  await fireEvent.changeText(screen.getByLabelText(label), value);
  await fireEvent(screen.getByLabelText(label), 'blur');
};

it('opens on what the dive holds, with its number (screen 38)', async () => {
  await open();

  expect(screen.getByRole('header', { name: 'Modifier la plongée, numéro 3' })).toBeOnTheScreen();
  expect(screen.getByLabelText(/^Profondeur max/)).toHaveDisplayValue('32,4');
  expect(button('Palanquée, section 3 sur 6, complète, 3 plongeurs')).toBeOnTheScreen();
  // Nothing typed yet: leaving is free.
  expect(jest.mocked(usePreventRemove).mock.lastCall?.[0]).toBe(false);
});

it('shows its title large on a long press, the bar not growing with the text', async () => {
  await open();
  const title = screen.getByRole('header', { name: /, numéro 3$/ });
  expect(title).toHaveProp('accessibilityShowsLargeContentViewer', true);
  expect(title).toHaveProp('accessibilityLargeContentTitle', expect.stringMatching(/, n° 3$/));
});

it('saves the change on the version it started from, and leaves the rest as it is', async () => {
  await open();
  await type(/^Profondeur max/, '30');
  await save();

  expect(await screen.findByText('Plongée n° 3 enregistrée')).toBeOnTheScreen();
  expect(mockRouter.dismissTo).toHaveBeenCalledWith({
    pathname: '/dives/[id]',
    params: { id: 'e3' },
  });
  expect(SYNC.sendLocalWrite).toHaveBeenCalledTimes(1);
  expect(drafts.clear).toHaveBeenCalledWith('e3');

  const { event, participation, observations, buddies, baseUpdatedAt } = sentDive();
  expect(baseUpdatedAt).toBe(T1);
  expect(participation).toMatchObject({ maxDepthM: 30, durationMin: 48, gasMix: 'NITROX32' });
  expect(event).toMatchObject({ id: 'e3', startedAt: FULL_DIVE.event.startedAt });
  // The counts the form does not show, the levels it did not change.
  expect(observations).toEqual(FULL_DIVE.participation.observations);
  expect(buddies.map(({ id, levelCode }) => [id, levelCode])).toEqual([
    ['b1', null],
    ['b2', null],
  ]);
  const { tables } = device.snapshot();
  expect(tables.participations.get('p3')?.maxDepthM).toBe(30);
});

it('keeps its own draft, with the version the change started from', async () => {
  await open();
  expect(drafts.load).toHaveBeenCalledWith('e3');
  await type(/^Profondeur max/, '30');
  await act(() => jest.advanceTimersByTimeAsync(DRAFT_DELAY_MS));

  expect(drafts.save).toHaveBeenLastCalledWith(
    'e3',
    expect.objectContaining({
      origin: {
        baseUpdatedAt: T1,
        values: expect.objectContaining({ maxDepthM: '32,4' }) as unknown,
      },
    }),
  );
});

/** The dive on a later version of the server, with this depth. */
const changedTo = (maxDepthM: number): LocalDive => ({
  ...FULL_DIVE,
  event: { ...FULL_DIVE.event, updatedAt: T2 },
  participation: { ...FULL_DIVE.participation, updatedAt: T2, maxDepthM },
});

it('builds on the diver’s own earlier save when it reaches the server meanwhile', async () => {
  await open();
  await type(/^Profondeur max/, '30');
  // Same content, later version: nothing was changed elsewhere.
  read.mockResolvedValue([changedTo(FULL_DIVE.participation.maxDepthM)]);
  await save();

  expect(sentDive().baseUpdatedAt).toBe(T2);
});

it('forgets the version of a draft once nothing is left of it', async () => {
  await open();
  await type(/^Profondeur max/, '30');
  await act(() => jest.advanceTimersByTimeAsync(DRAFT_DELAY_MS));
  const draft = drafts.save.mock.lastCall?.[1];
  await screen.unmount();

  // Already saved, and accepted since: the draft holds what the dive does.
  drafts.load.mockResolvedValue(draft ?? null);
  read.mockResolvedValue([changedTo(30)]);
  queryClient.clear();
  await open();
  await type(/^Profondeur max/, '31');
  await save();

  expect(sentDive().baseUpdatedAt).toBe(T2);
});

it('sends a resumed draft on its own version, not on one received since', async () => {
  await open();
  await type(/^Profondeur max/, '30');
  await act(() => jest.advanceTimersByTimeAsync(DRAFT_DELAY_MS));
  const draft = drafts.save.mock.lastCall?.[1];
  await screen.unmount();

  // Changed on the web meanwhile.
  drafts.load.mockResolvedValue(draft ?? null);
  read.mockResolvedValue([changedTo(20)]);
  queryClient.clear();
  await open();
  expect(screen.getByLabelText(/^Profondeur max/)).toHaveDisplayValue('30');
  await save();

  expect(sentDive().baseUpdatedAt).toBe(T1);
});

it('keeps what is typed, on its own version, when the dive changes elsewhere meanwhile', async () => {
  await open();
  await type(/^Profondeur max/, '30');
  read.mockResolvedValue([changedTo(20)]);
  await act(() => queryClient.invalidateQueries());

  expect(screen.getByLabelText(/^Profondeur max/)).toHaveDisplayValue('30');
  await save();
  expect(sentDive().baseUpdatedAt).toBe(T1);
});

it('opens on the section to complete', async () => {
  await open('e2', 'conditions');

  expect(button(/^Conditions, section 5 sur 6/)).toHaveAccessibilityValue({ text: 'développée' });
  expect(button(/^Déroulé, section 2 sur 6/)).toHaveAccessibilityValue({ text: 'réduite' });
  expect(speakFrom).toHaveBeenCalled();
});

it('shows the dive again in the tab it was opened from', async () => {
  await open('e3', undefined, 'sites');
  await type(/^Profondeur max/, '30');
  await save();
  await screen.findByText('Plongée n° 3 enregistrée');
  expect(mockRouter.dismissTo).toHaveBeenCalledWith({
    pathname: '/sites/dives/[id]',
    params: { id: 'e3' },
  });
});

it('says that the dive is not in the log', async () => {
  await render(
    <QueryClientProvider client={queryClient}>
      <DiveNoticeProvider>
        <EditDiveScreen id="unknown" tab="dives" />
      </DiveNoticeProvider>
    </QueryClientProvider>,
  );
  expect(await screen.findByRole('header', { name: 'Plongée introuvable' })).toBeOnTheScreen();
});

describe('a dive the server refused (screen 36)', () => {
  const REFUSED: LocalDive = {
    ...FULL_DIVE,
    buddies: FULL_DIVE.buddies.slice(0, 1),
    missingBuddyIds: ['b2'],
    unsent: 'to-fix',
    toFix: { team: MISSING_MEMBER_MESSAGE },
  };
  const SUMMARY = 'Le serveur a refusé ces valeurs, 1 champ à corriger, ta saisie est gardée';

  it('says what to fix, and lets the missing member be removed', async () => {
    read.mockResolvedValue([REFUSED]);
    await open();

    expect(screen.getByLabelText(SUMMARY)).toBeOnTheScreen();
    expect(button('Palanquée, section 3 sur 6, à corriger, 3 plongeurs')).toHaveAccessibilityValue({
      text: 'développée',
    });
    expect(screen.getByLabelText('Membre introuvable')).toBeOnTheScreen();
    expect(
      button(
        'Ajouter un plongeur, erreur, un membre de la palanquée n’existe plus : retire-le ou choisis-en un autre.',
      ),
    ).toBeOnTheScreen();

    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    await press('Retirer le membre introuvable');
    expect(announce).toHaveBeenLastCalledWith('Membre introuvable retiré', { queue: true });
    expect(screen.queryByLabelText(SUMMARY)).not.toBeOnTheScreen();
    await save();

    expect(sentDive().buddies.map(({ id }) => id)).toEqual(['b1']);
  });

  it('is not sent again with the missing member', async () => {
    read.mockResolvedValue([REFUSED]);
    await open();
    await save();

    expect(device.snapshot().outbox).toEqual([]);
    // The form's own refusal now.
    expect(screen.getByLabelText('1 champ à corriger')).toBeOnTheScreen();
  });

  it('no longer blames a field the resumed draft has changed', async () => {
    read.mockResolvedValue([{ ...REFUSED, toFix: { team: 'x', maxDepthM: 'Trop profond.' } }]);
    await open();
    await type(/^Profondeur max/, '30');
    await act(() => jest.advanceTimersByTimeAsync(DRAFT_DELAY_MS));
    const draft = drafts.save.mock.lastCall?.[1];
    const values: DiveFormValues | undefined = draft?.values;
    expect(values?.maxDepthM).toBe('30');
    await screen.unmount();

    drafts.load.mockResolvedValue(draft ?? null);
    await open();

    expect(screen.getByLabelText(SUMMARY)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Profondeur max' })).not.toBeOnTheScreen();
  });
});
