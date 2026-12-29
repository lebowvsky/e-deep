import { act, render } from '@testing-library/react-native';
import { hide } from 'expo-splash-screen';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';

import { MAX_LOG_WAIT_MS, StartupEnd } from './StartupEnd';

jest.mock('expo-splash-screen', () => ({
  hide: jest.fn(),
  preventAutoHideAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));

const sessionIs = (status: Session['status']) =>
  jest.mocked(useSession).mockReturnValue({ status } as Session);

beforeEach(() => jest.mocked(hide).mockClear());
afterEach(() => jest.useRealTimers());

it.each(['signed-out', 'unavailable'] as const)(
  'keeps the native splash screen until the session is known (%s)',
  async (status) => {
    sessionIs('loading');
    const { rerender } = await render(<StartupEnd />);
    expect(hide).not.toHaveBeenCalled();

    sessionIs(status);
    await rerender(<StartupEnd />);
    expect(hide).toHaveBeenCalledTimes(1);
  },
);

it('leaves it to the log once signed in, but never stays stuck on it', async () => {
  jest.useFakeTimers();
  sessionIs('signed-in');
  await render(<StartupEnd />);
  expect(hide).not.toHaveBeenCalled();

  await act(() => jest.advanceTimersByTime(MAX_LOG_WAIT_MS));
  expect(hide).toHaveBeenCalledTimes(1);
});

it('stops waiting for the log when the session ends', async () => {
  jest.useFakeTimers();
  sessionIs('signed-in');
  const { rerender } = await render(<StartupEnd />);
  sessionIs('signed-out');
  await rerender(<StartupEnd />);
  expect(hide).toHaveBeenCalledTimes(1);

  await act(() => jest.advanceTimersByTime(MAX_LOG_WAIT_MS));
  expect(hide).toHaveBeenCalledTimes(1);
});
