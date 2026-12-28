import { act, render, screen, userEvent } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { useSession } from '@/features/auth/session/SessionProvider';

import { SettingsScreen } from './SettingsScreen';

jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));

const signOut = jest.fn(() => Promise.resolve());
let alert: jest.SpiedFunction<typeof Alert.alert>;

beforeEach(() => {
  jest.clearAllMocks();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.mocked(useSession).mockReturnValue({
    status: 'signed-out',
    signIn: jest.fn(),
    signOut,
    retry: jest.fn(),
  });
});

it('signs out only once the system alert is confirmed (screen 72)', async () => {
  await render(<SettingsScreen />);

  await userEvent.setup().press(screen.getByRole('button', { name: 'Se déconnecter' }));

  const [title, message, buttons] = alert.mock.lastCall ?? [];
  expect(title).toBe('Se déconnecter ?');
  expect(message).toBe(
    'Les données de cet appareil seront effacées. Ton carnet reste sur ton compte.',
  );
  expect(buttons?.map(({ text, style }) => [text, style])).toEqual([
    ['Annuler', 'cancel'],
    ['Se déconnecter', 'destructive'],
  ]);
  expect(signOut).not.toHaveBeenCalled();

  await act(() => {
    buttons?.[1]?.onPress?.();
  });

  expect(signOut).toHaveBeenCalledTimes(1);
});
