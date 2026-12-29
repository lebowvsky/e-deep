import { render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { SessionUnavailableScreen } from './SessionUnavailableScreen';

jest.mock('react-native-safe-area-context', () => {
  const { default: mock }: { default: object } = jest.requireActual(
    'react-native-safe-area-context/jest/mock',
  );
  return mock;
});

it('sends the screen readers to its title, again when the reason changes', async () => {
  const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent');
  focus.mockClear();
  const page = (reason: 'network' | 'sign-out') => (
    <SessionUnavailableScreen reason={reason} onRetry={jest.fn()} onSignOut={jest.fn()} />
  );

  const { rerender } = await render(page('network'));
  expect(focus).toHaveBeenCalledTimes(1);

  await rerender(page('sign-out'));
  expect(screen.getByRole('header', { name: 'Déconnexion inachevée' })).toBeOnTheScreen();
  expect(focus).toHaveBeenCalledTimes(2);
  expect(focus).toHaveBeenLastCalledWith(expect.anything(), 'focus');
});
