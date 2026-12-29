import { render } from '@testing-library/react-native';
import { hide } from 'expo-splash-screen';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';

import { StartupEnd } from './StartupEnd';

jest.mock('expo-splash-screen', () => ({
  hide: jest.fn(),
  preventAutoHideAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));

const sessionIs = (status: Session['status']) =>
  jest.mocked(useSession).mockReturnValue({ status } as Session);

it.each(['signed-in', 'signed-out', 'unavailable'] as const)(
  'keeps the native splash screen until the session is known (%s)',
  async (status) => {
    jest.mocked(hide).mockClear();
    sessionIs('loading');
    const { rerender } = await render(<StartupEnd />);
    expect(hide).not.toHaveBeenCalled();

    sessionIs(status);
    await rerender(<StartupEnd />);
    expect(hide).toHaveBeenCalledTimes(1);
  },
);
