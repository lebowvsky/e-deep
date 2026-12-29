import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { headerMenu } from './headerMenu';

jest.mock('react-native-safe-area-context', () => {
  const { default: mock }: { default: object } = jest.requireActual(
    'react-native-safe-area-context/jest/mock',
  );
  return mock;
});

const onPress = jest.fn();
const actions = [{ label: 'Supprimer', icon: 'delete', destructive: true, onPress }] as const;

beforeEach(() => onPress.mockClear());

it('is drawn by the system on iOS', () => {
  const [menu] = headerMenu(actions).unstable_headerRightItems?.({}) ?? [];

  expect(menu).toMatchObject({
    type: 'menu',
    accessibilityLabel: 'Plus d’actions',
    icon: { type: 'sfSymbol', name: 'ellipsis' },
    menu: { items: [{ type: 'action', label: 'Supprimer', destructive: true, onPress }] },
  });
});

describe('on Android', () => {
  const showMenu = async () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    const { headerRight } = headerMenu(actions);
    platform.restore();
    await render(<>{headerRight?.({ canGoBack: true })}</>);
    await fireEvent.press(screen.getByRole('button', { name: 'Plus d’actions' }));
  };

  it('opens on its actions, and closes before running one', async () => {
    await showMenu();
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Supprimer' }));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menuitem')).not.toBeOnTheScreen();
  });

  it('closes when touched outside', async () => {
    await showMenu();
    await fireEvent.press(screen.getByTestId('menu-backdrop', { includeHiddenElements: true }));

    expect(onPress).not.toHaveBeenCalled();
    expect(screen.queryByRole('menuitem')).not.toBeOnTheScreen();
  });
});
