import type { OnboardingStatus } from '@e-deep/shared';
import { render } from '@testing-library/react-native';
import { hide } from 'expo-splash-screen';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';
import { useSync, type Sync } from '@/features/sync/SyncProvider';

import { useLogbook } from '../hooks/useLogbook';
import { LogStartupEnd } from './LogStartupEnd';

jest.mock('expo-splash-screen', () => ({
  hide: jest.fn(),
  preventAutoHideAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/sync/SyncProvider', () => ({ useSync: jest.fn() }));
jest.mock('../hooks/useLogbook', () => ({ useLogbook: jest.fn() }));

const sessionAt = (onboarding: OnboardingStatus) =>
  jest
    .mocked(useSession)
    .mockReturnValue({ status: 'signed-in', me: { onboarding } } as unknown as Session);
const syncIs = (sync: Partial<Sync>) => jest.mocked(useSync).mockReturnValue(sync as Sync);
const logIsPending = (isPending: boolean) =>
  jest.mocked(useLogbook).mockReturnValue({ isPending } as ReturnType<typeof useLogbook>);

beforeEach(() => {
  jest.mocked(hide).mockClear();
  jest.mocked(useLogbook).mockClear();
  sessionAt('complete');
  logIsPending(true);
});

it('keeps the native splash screen until the log is read', async () => {
  syncIs({ hasLog: undefined, isRunning: true, issue: null });
  const { rerender } = await render(<LogStartupEnd />);
  syncIs({ hasLog: true, isRunning: true, issue: null });
  await rerender(<LogStartupEnd />);
  expect(hide).not.toHaveBeenCalled();

  logIsPending(false);
  await rerender(<LogStartupEnd />);
  expect(hide).toHaveBeenCalledTimes(1);
});

it.each<[string, Partial<Sync>]>([
  ['not downloaded yet', { hasLog: false, isRunning: true, issue: null }],
  ['unreadable', { hasLog: undefined, isRunning: false, issue: 'failed' }],
])('does not wait for a log that is %s', async (_, sync) => {
  syncIs(sync);
  await render(<LogStartupEnd />);
  expect(hide).toHaveBeenCalledTimes(1);
});

it('neither waits for the log nor reads it while the account asks for something', async () => {
  sessionAt('consent-required');
  await render(<LogStartupEnd />);
  expect(hide).toHaveBeenCalledTimes(1);
  expect(useLogbook).not.toHaveBeenCalled();
});
