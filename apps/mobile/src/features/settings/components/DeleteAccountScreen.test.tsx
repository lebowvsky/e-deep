import { ApiError } from '@e-deep/client/http';
import { AuthError } from '@e-deep/client/session';
import { createMemoryLocalStore } from '@e-deep/client/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, userEvent } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';
import { meResponse } from '@/features/auth/testing/sessionFixtures';
import { useLogbook } from '@/features/dives/hooks/useLogbook';
import { useSync } from '@/features/sync/SyncProvider';
import { queryClient } from '@/shared/lib/query/queryClient';

import { SERVER_DOWN, UNREACHABLE } from '@/features/auth/signInFailure';
import { UNCONFIRMED, WRONG_PASSWORD } from '../hooks/useDeleteAccount';
import { DeleteAccountScreen } from './DeleteAccountScreen';

jest.mock('@/shared/lib/mapCache');
jest.mock('../../../../modules/device-privacy');
const mockPreventRemove = jest.fn<void, [boolean]>();
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  usePreventRemove: (isPrevented: boolean) => mockPreventRemove(isPrevented),
  router: {},
}));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 0 }));
jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/sync/SyncProvider', () => ({ useSync: jest.fn() }));
jest.mock('@/features/dives/hooks/useLogbook', () => ({ useLogbook: jest.fn() }));

const deleteAccount = jest.fn<Promise<void>, [string]>();
let announced: jest.SpiedFunction<typeof AccessibilityInfo.announceForAccessibility>;

const DELETE = 'Supprimer définitivement';
const TYPE_FIRST = `${DELETE}, saisis d’abord ton mot de passe`;
const FIELD = 'Mot de passe, saisis-le pour confirmer';

beforeEach(() => {
  deleteAccount.mockReset();
  deleteAccount.mockResolvedValue();
  announced = jest
    .spyOn(AccessibilityInfo, 'announceForAccessibility')
    .mockImplementation(() => undefined);
  const session: Session = {
    status: 'signed-in',
    me: meResponse(),
    store: createMemoryLocalStore(),
    localWrites: createMemoryLocalStore(),
    logbook: {
      read: jest.fn(),
      countChanges: jest.fn(),
      readSites: jest.fn(),
      readLevels: jest.fn(),
      readUnlistedChanges: jest.fn(),
      readLostChanges: jest.fn(),
      readMergedSites: jest.fn(),
      readConflict: jest.fn(),
    },
    drafts: { load: jest.fn(), save: jest.fn(), clear: jest.fn() },
    downloadMark: { read: jest.fn(), write: jest.fn() },
    countUnsynced: jest.fn(),
    check: jest.fn(),
    requireStep: jest.fn(),
    grantConsent: jest.fn(),
    onUnauthenticated: jest.fn(),
    signIn: jest.fn(),
    signOut: jest.fn(),
    signOutEverywhere: jest.fn(),
    deleteAccount,
    eraseDevice: jest.fn(),
    retry: jest.fn(),
  };
  jest.mocked(useSession).mockReturnValue(session);
  withLog(true, 127);
});

function withLog(hasLog: boolean, count: number): void {
  jest.mocked(useSync).mockReturnValue({
    isRunning: false,
    receivedDives: 0,
    hasLog,
    lastPulledAt: null,
    issue: null,
    refresh: jest.fn(),
    sendLocalWrite: jest.fn(),
  });
  // Only the number of dives is read.
  const partial: Partial<ReturnType<typeof useLogbook>> = { data: Array(count).fill(null) };
  jest.mocked(useLogbook).mockReturnValue(partial as ReturnType<typeof useLogbook>);
}

const open = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <DeleteAccountScreen />
    </QueryClientProvider>,
  );

async function typeAndDelete(password = 'secret'): Promise<void> {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/^Mot de passe/), password);
  await user.press(screen.getByRole('button', { name: DELETE }));
}

const refusal = (code: 'invalid-credentials') => new AuthError({ code });

it('says what is erased, and waits for the password', async () => {
  await open();
  expect(screen.getByRole('header', { name: 'Supprimer mon compte' })).toBeOnTheScreen();
  expect(screen.getByRole('header', { name: 'Effacés définitivement' })).toBeOnTheScreen();
  for (const erased of [
    'Ton compte et ton profil',
    'Ton carnet : 127 plongées',
    'Tes sites',
    'Tes binômes',
  ]) {
    expect(screen.getByText(erased)).toBeOnTheScreen();
  }
  expect(screen.getByRole('button', { name: TYPE_FIRST })).toBeDisabled();
});

it.each([
  ['not downloaded whole', false, 12],
  ['empty', true, 0],
])('gives no number for a log %s', async (_case, hasLog, count) => {
  withLog(hasLog, count);
  await open();
  expect(screen.getByText('Ton carnet')).toBeOnTheScreen();
});

it('shows and hides the password', async () => {
  await open();
  const user = userEvent.setup();
  expect(screen.getByLabelText(FIELD)).toHaveProp('secureTextEntry', true);
  await user.press(screen.getByRole('button', { name: 'Afficher le mot de passe' }));
  expect(screen.getByLabelText(FIELD)).toHaveProp('secureTextEntry', false);
  await user.press(screen.getByRole('button', { name: 'Masquer le mot de passe' }));
  expect(screen.getByLabelText(FIELD)).toHaveProp('secureTextEntry', true);
});

it('asks once, cannot be left meanwhile, and says it is running', async () => {
  let finish: () => void = () => undefined;
  deleteAccount.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await open();
  await typeAndDelete();

  const button = screen.getByRole('button', { name: 'Suppression en cours' });
  expect(button).toHaveAccessibilityValue({ text: 'en cours' });
  expect(announced).toHaveBeenCalledWith('Suppression en cours');
  expect(screen.getByLabelText(FIELD)).toBeDisabled();
  expect(mockPreventRemove).toHaveBeenLastCalledWith(true);
  await userEvent.setup().press(button);
  expect(deleteAccount.mock.calls).toEqual([['secret']]);
  await act(() => finish());
});

it('empties the field on a wrong password, until the diver types again', async () => {
  deleteAccount.mockRejectedValueOnce(refusal('invalid-credentials'));
  await open();
  await typeAndDelete('wrong');

  const field = screen.getByLabelText('Mot de passe, erreur, mot de passe incorrect.');
  expect(field).toHaveDisplayValue('');
  expect(screen.getByText(WRONG_PASSWORD, { includeHiddenElements: true })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: TYPE_FIRST })).toBeDisabled();
  expect(mockPreventRemove).toHaveBeenLastCalledWith(false);

  await userEvent.setup().type(field, 's');
  expect(screen.getByLabelText(FIELD)).toBeOnTheScreen();
});

it.each([
  ['no network', new ApiError('network', 'x'), UNREACHABLE],
  ['no answer in time', new ApiError('timeout', 'x'), UNCONFIRMED],
  ['an answer lost by a proxy', new ApiError('http', 'x', { status: 504 }), UNCONFIRMED],
  ['a server failure', new ApiError('http', 'x', { status: 503 }), SERVER_DOWN],
])('says so and lets try again on %s', async (_case, error, message) => {
  deleteAccount.mockRejectedValueOnce(error);
  await open();
  await typeAndDelete();

  expect(screen.getByRole('alert')).toHaveTextContent(message);
  await userEvent.setup().press(screen.getByRole('button', { name: DELETE }));
  expect(deleteAccount).toHaveBeenCalledTimes(2);
});

it('waits after too many attempts', async () => {
  deleteAccount.mockRejectedValueOnce(
    new AuthError({ code: 'too-many-attempts', retryAfterS: 60 }),
  );
  await open();
  await typeAndDelete();

  expect(screen.getByRole('alert')).toHaveTextContent(/^Trop de tentatives\. Réessaie dans/);
  expect(
    screen.getByRole('button', { name: `${DELETE}, attends avant de réessayer` }),
  ).toBeDisabled();
});
